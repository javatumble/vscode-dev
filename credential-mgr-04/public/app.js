const CredentialManager = (() => {
  const STORAGE_KEY = "credentials";
  let credentials = [];

  function loadCredentials() {
    try {
      credentials = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch {
      credentials = [];
    }

    return [...credentials];
  }

  function saveCredentials() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(credentials));
  }

  function createId() {
    if (globalThis.crypto?.randomUUID) {
      return globalThis.crypto.randomUUID();
    }

    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function addCredential(credential) {
    const newCredential = { ...credential, id: credential.id || createId() };
    credentials.push(newCredential);
    saveCredentials();
    return newCredential;
  }

  function updateCredential(id, changes) {
    const index = credentials.findIndex((credential) => credential.id === id);
    if (index === -1) return null;

    credentials[index] = { ...credentials[index], ...changes, id };
    saveCredentials();
    return credentials[index];
  }

  function deleteCredential(id) {
    const initialLength = credentials.length;
    credentials = credentials.filter((credential) => credential.id !== id);

    if (credentials.length !== initialLength) {
      saveCredentials();
      return true;
    }

    return false;
  }

  function getCredentials() {
    return [...credentials];
  }

  function secureRandomIndex(maximum) {
    if (globalThis.crypto?.getRandomValues) {
      const values = new Uint32Array(1);
      globalThis.crypto.getRandomValues(values);
      return values[0] % maximum;
    }

    return Math.floor(Math.random() * maximum);
  }

  function generatePassword(length = 14) {
    const groups = [
      "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
      "abcdefghijklmnopqrstuvwxyz",
      "0123456789",
      "!@#$%^&*_-+=",
    ];
    const allCharacters = groups.join("");
    const characters = groups.map(
      (group) => group[secureRandomIndex(group.length)],
    );

    while (characters.length < Math.max(length, groups.length)) {
      characters.push(allCharacters[secureRandomIndex(allCharacters.length)]);
    }

    for (let index = characters.length - 1; index > 0; index -= 1) {
      const swapIndex = secureRandomIndex(index + 1);
      [characters[index], characters[swapIndex]] = [
        characters[swapIndex],
        characters[index],
      ];
    }

    return characters.slice(0, length).join("");
  }

  loadCredentials();

  return {
    addCredential,
    deleteCredential,
    generatePassword,
    getCredentials,
    loadCredentials,
    updateCredential,
  };
})();

function initializeApp() {
  const elements = {
    accountCount: document.querySelector("#account-count"),
    cancelButton: document.querySelector("#cancel-button"),
    categoryFilter: document.querySelector("#category-filter"),
    closeModalButton: document.querySelector("#close-modal-button"),
    form: document.querySelector("#credential-form"),
    generateButton: document.querySelector("#generate-password-button"),
    list: document.querySelector("#credentials-list"),
    modal: document.querySelector("#credential-modal"),
    openModalButton: document.querySelector("#open-modal-button"),
    passwordInput: document.querySelector("#password-input"),
    resultCount: document.querySelector("#result-count"),
    searchInput: document.querySelector("#search-input"),
    toast: document.querySelector("#toast"),
  };

  if (!elements.form || !elements.list) return;

  let toastTimer;

  function refreshIcons() {
    globalThis.lucide?.createIcons();
  }

  function showToast(message) {
    clearTimeout(toastTimer);
    elements.toast.textContent = message;
    elements.toast.classList.add("visible");
    toastTimer = setTimeout(
      () => elements.toast.classList.remove("visible"),
      2200,
    );
  }

  function iconButton(icon, label, action, extraClass = "") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `icon-button ${extraClass}`.trim();
    button.setAttribute("aria-label", label);
    button.title = label;
    button.dataset.action = action;
    button.innerHTML = `<i data-lucide="${icon}" aria-hidden="true"></i>`;
    return button;
  }

  function textElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }

  function createCredentialLine(label, value, type) {
    const line = document.createElement("div");
    line.className = "credential-line";

    const valueWrap = document.createElement("div");
    valueWrap.className = "credential-value";
    valueWrap.append(textElement("span", "", label));
    const display = textElement(
      "strong",
      "",
      type === "password" ? "••••••••••••" : value,
    );
    display.dataset.value = value;
    display.dataset.field = type;
    valueWrap.append(display);

    const actions = document.createElement("div");
    actions.className = "line-actions";
    if (type === "password")
      actions.append(iconButton("eye", "Show password", "toggle-password"));
    actions.append(
      iconButton("copy", `Copy ${label.toLowerCase()}`, `copy-${type}`),
    );
    line.append(valueWrap, actions);
    return line;
  }

  function createCredentialCard(credential, index) {
    const card = document.createElement("article");
    card.className = "credential-card";
    card.dataset.id = credential.id;
    card.style.animationDelay = `${Math.min(index * 45, 225)}ms`;

    const cardTop = document.createElement("div");
    cardTop.className = "card-top";
    const identity = document.createElement("div");
    identity.className = "site-identity";
    identity.append(
      textElement(
        "span",
        "site-avatar",
        credential.website.charAt(0).toUpperCase() || "?",
      ),
    );
    const details = document.createElement("div");
    details.append(textElement("h3", "", credential.website));

    if (credential.url) {
      const link = document.createElement("a");
      link.href = credential.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = credential.url.replace(/^https?:\/\//, "");
      details.append(link);
    }

    identity.append(details);
    cardTop.append(
      identity,
      textElement("span", "category-label", credential.category || "Other"),
    );

    const cardActions = document.createElement("div");
    cardActions.className = "card-actions";
    cardActions.append(
      iconButton("trash-2", "Delete credential", "delete", "danger"),
    );

    card.append(
      cardTop,
      createCredentialLine("Username", credential.username, "username"),
      createCredentialLine("Password", credential.password, "password"),
      cardActions,
    );
    return card;
  }

  function renderCredentials(filter = "All", search = "") {
    const normalizedSearch = search.trim().toLowerCase();
    const filteredCredentials = CredentialManager.getCredentials().filter(
      (credential) => {
        const matchesCategory =
          filter === "All" || credential.category === filter;
        const searchableText =
          `${credential.website} ${credential.username} ${credential.url || ""} ${credential.notes || ""}`.toLowerCase();
        return matchesCategory && searchableText.includes(normalizedSearch);
      },
    );

    elements.list.replaceChildren();

    if (filteredCredentials.length === 0) {
      const emptyState = document.createElement("div");
      emptyState.className = "empty-state";
      emptyState.innerHTML =
        '<div><i data-lucide="shield-plus" aria-hidden="true"></i><strong>No credentials found</strong><span>Add an account or adjust your filters.</span></div>';
      elements.list.append(emptyState);
    } else {
      filteredCredentials.forEach((credential, index) => {
        elements.list.append(createCredentialCard(credential, index));
      });
    }

    const total = CredentialManager.getCredentials().length;
    elements.accountCount.textContent = total;
    elements.resultCount.textContent = `${filteredCredentials.length} ${filteredCredentials.length === 1 ? "result" : "results"}`;
    refreshIcons();
  }

  function renderCurrentView() {
    renderCredentials(
      elements.categoryFilter.value,
      elements.searchInput.value,
    );
  }

  function closeModal() {
    elements.modal.close();
    elements.form.reset();
  }

  elements.openModalButton.addEventListener("click", () =>
    elements.modal.showModal(),
  );
  elements.closeModalButton.addEventListener("click", closeModal);
  elements.cancelButton.addEventListener("click", closeModal);
  elements.modal.addEventListener("click", (event) => {
    if (event.target === elements.modal) closeModal();
  });

  elements.generateButton.addEventListener("click", () => {
    elements.passwordInput.value = CredentialManager.generatePassword();
    elements.passwordInput.focus();
  });

  elements.form.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(elements.form);
    CredentialManager.addCredential(Object.fromEntries(formData.entries()));
    closeModal();
    renderCurrentView();
    showToast("Credential saved");
  });

  elements.searchInput.addEventListener("input", renderCurrentView);
  elements.categoryFilter.addEventListener("change", renderCurrentView);

  elements.list.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]");
    const card = event.target.closest(".credential-card");
    if (!button || !card) return;

    const credential = CredentialManager.getCredentials().find(
      (item) => item.id === card.dataset.id,
    );
    if (!credential) return;

    if (button.dataset.action === "delete") {
      if (window.confirm(`Delete ${credential.website} from your vault?`)) {
        CredentialManager.deleteCredential(credential.id);
        renderCurrentView();
        showToast("Credential deleted");
      }
      return;
    }

    if (button.dataset.action === "toggle-password") {
      const display = card.querySelector('[data-field="password"]');
      const isHidden = display.textContent.includes("•");
      display.textContent = isHidden ? credential.password : "••••••••••••";
      button.setAttribute(
        "aria-label",
        isHidden ? "Hide password" : "Show password",
      );
      button.title = isHidden ? "Hide password" : "Show password";
      button.innerHTML = `<i data-lucide="${isHidden ? "eye-off" : "eye"}" aria-hidden="true"></i>`;
      refreshIcons();
      return;
    }

    const field = button.dataset.action.replace("copy-", "");
    if (field === "username" || field === "password") {
      try {
        await navigator.clipboard.writeText(credential[field]);
        showToast(`${field === "username" ? "Username" : "Password"} copied`);
      } catch {
        showToast("Clipboard access was blocked");
      }
    }
  });

  renderCredentials();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeApp);
  } else {
    initializeApp();
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = CredentialManager;
}
