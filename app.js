const GAMES = [
  { id: "standoff2", name: "STANDOFF 2" },
  { id: "pubgmobile", name: "PUBG MOBILE" },
  { id: "blackrussia", name: "BLACK RUSSIA" },
  { id: "appgallery", name: "AppGallery" },
];
const STORAGE_KEY = "funbase.accounts.v1";
const SPEND_AMOUNTS = [80, 119, 499, 399];
const PUBG_SPEND_AMOUNTS = [75, 150, 225, 399, 499];
const GOLD_CREDIT_RATE = 0.8;
const MIN_COUPON_BALANCE = 68;
const appView = document.querySelector("#app-view");
const stageElement = document.querySelector(".stage");
const accountDialog = document.querySelector("#account-dialog");
const accountForm = document.querySelector("#account-form");
const loginInput = document.querySelector("#account-login");
const balanceInput = document.querySelector("#account-balance");
const loginLabel = document.querySelector("#account-login-label");
const balanceLabel = document.querySelector("#account-balance-label");
const expiryInput = document.querySelector("#account-expiry");
const expiryField = document.querySelector("#expiry-field");
const formRow = document.querySelector("#form-row");
const gameFields = document.querySelector("#game-fields");
const formTitle = document.querySelector("#account-form-title");
const formError = document.querySelector("#form-error");
const accountSortModes = Object.create(null);
let storageError = "";
let database;

const emptyDatabase = () => Object.fromEntries(GAMES.map(({ id }) => [id, []]));
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

function normalizeCouponBalance(balance) {
  return balance < MIN_COUPON_BALANCE ? 0 : balance;
}

function readDatabase() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return emptyDatabase();
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new TypeError("Формат локальной базы не распознан.");
  }
  const result = emptyDatabase();
  for (const { id } of GAMES) {
    const accounts = parsed[id] ?? [];
    if (!Array.isArray(accounts)) throw new TypeError("Формат локальной базы не распознан.");
    for (const account of accounts) {
      if (
        !account ||
        typeof account.id !== "string" ||
        typeof account.login !== "string" ||
        (account.password !== undefined && typeof account.password !== "string") ||
        (account.level !== undefined && (!Number.isInteger(account.level) || account.level < 1)) ||
        (account.auto !== undefined && typeof account.auto !== "string") ||
        (account.server !== undefined && typeof account.server !== "string") ||
        (account.description !== undefined && typeof account.description !== "string") ||
        typeof account.expiry !== "string" ||
        !Number.isFinite(account.balance) ||
        account.balance < 0 ||
        (account.expiry !== "" && !validDate(account.expiry))
      ) {
        throw new TypeError("Формат локальной базы не распознан.");
      }
    }
    result[id] = accounts;
  }
  const appGalleryIds = new Set(result.appgallery.map(({ id }) => id));
  result.appgallery.push(...result.pubgmobile.filter(({ id }) => !appGalleryIds.has(id)));
  result.pubgmobile = [];
  result.appgallery = result.appgallery.map((account) => ({
    ...account,
    balance: normalizeCouponBalance(account.balance),
  }));
  return result;
}

try {
  database = readDatabase();
} catch (error) {
  if (error instanceof SyntaxError) {
    storageError = "Локальную базу не удалось прочитать. Данные не перезаписывались.";
  } else if (error instanceof TypeError) {
    storageError = error.message;
  } else if (error instanceof DOMException) {
    storageError = "Браузер не разрешил доступ к локальному хранилищу.";
  } else {
    throw error;
  }
  database = emptyDatabase();
}

function persist(nextDatabase) {
  if (storageError) {
    formError.textContent = storageError;
    return false;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextDatabase));
    database = nextDatabase;
    return true;
  } catch (error) {
    if (error instanceof DOMException) {
      storageError = "Не удалось сохранить данные в браузере. Освободи место и попробуй снова.";
      render();
      return false;
    }
    throw error;
  }
}

function currentGame() {
  return GAMES.find(({ id }) => id === location.hash.slice(1));
}

function accountCollectionId(game) {
  return game.id === "pubgmobile" ? "appgallery" : game.id;
}

function accountsForGame(game) {
  return database[accountCollectionId(game)];
}

function addStorageError(parent) {
  if (storageError) parent.append(element("p", "storage-error", storageError));
}

function renderHome() {
  stageElement.classList.remove("stage--database");
  stageElement.removeAttribute("data-game");
  appView.classList.add("app-view--home");
  appView.classList.remove("app-view--database");
  const section = element("section", "home-view");
  const grid = element("div", "game-grid");
  for (const game of GAMES) {
    const appGallery = game.id === "appgallery";
    const button = element("button", appGallery ? "game-card game-card--appgallery" : "game-card");
    button.type = "button";
    button.dataset.game = game.id;
    button.append(element("span", "game-card__name", game.name));
    grid.append(button);
  }
  section.append(grid);
  addStorageError(section);
  appView.replaceChildren(section);
}

function couponTimeRemaining(dateValue) {
  const [year, month, day] = dateValue.split("-").map(Number);
  const expiryTime = new Date(year, month - 1, day, 23, 59, 59, 999).getTime();
  const remaining = expiryTime - Date.now();
  if (remaining <= 0) return { text: "Истёк", expired: true };

  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor((remaining % 86400000) / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  return { text: `${days} дн. ${hours} ч. ${minutes} мин.`, expired: false };
}

function updateExpiryCountdown(countdown) {
  const { text, expired } = couponTimeRemaining(countdown.dataset.expiryCountdown);
  countdown.textContent = text;
  countdown.classList.toggle("account-expiry--expired", expired);
}

function updateExpiryCountdowns() {
  for (const countdown of appView.querySelectorAll("[data-expiry-countdown]")) {
    updateExpiryCountdown(countdown);
  }
}

function appendCouponExpiry(parent, dateValue) {
  if (!dateValue) {
    appendMeta(parent, "Срок купона", "Без срока");
    return;
  }

  const item = element("span", "account-meta");
  const countdown = element("strong");
  countdown.dataset.expiryCountdown = dateValue;
  updateExpiryCountdown(countdown);
  item.append(countdown);
  parent.append(item);
}

function appendMeta(parent, label, value, className = "") {
  const item = element("span", "account-meta");
  item.append(document.createTextNode(`${label}: `));
  item.append(element("strong", className, value));
  parent.append(item);
}

function addGameField(name, labelText, type, value, required = false, wide = false) {
  const field = element("label", wide ? "game-field game-field--wide" : "game-field");
  field.append(element("span", "", labelText));
  const control = element(type === "textarea" ? "textarea" : "input");
  if (type !== "textarea") control.type = type;
  control.id = `account-${name}`;
  control.name = name;
  control.value = value ?? "";
  control.required = required;
  if (name === "level") {
    control.min = "1";
    control.step = "1";
  }
  if (name === "password") control.autocomplete = "new-password";
  field.append(control);
  gameFields.append(field);
  return control;
}

function appendPassword(parent, account) {
  if (!account.password) return;
  const item = element("span", "account-meta");
  item.append(document.createTextNode("Пароль: "));
  const button = element("button", "account-password", "********");
  button.type = "button";
  button.dataset.action = "copy-password";
  button.dataset.id = account.id;
  button.title = "Скопировать пароль";
  button.setAttribute("aria-label", "Скопировать пароль");
  item.append(button);
  parent.append(item);
}

function renderAccount(account, game) {
  const isGoldGame = game.id === "standoff2";
  const card = element("article", "account-card");
  const heading = element("div", "account-card__header");
  const title = element("div", "account-card__title");
  const login = element("button", "account-login", account.login);
  login.type = "button";
  login.dataset.action = "copy-login";
  login.dataset.id = account.id;
  login.title = "Скопировать логин";
  const copyFeedback = element("span", "copy-feedback");
  copyFeedback.setAttribute("role", "status");
  copyFeedback.setAttribute("aria-live", "polite");
  title.append(login, copyFeedback);
  heading.append(title);
  const actions = element("div", "account-card__actions");
  const edit = element("button", "card-action", "Изменить");
  edit.type = "button";
  edit.dataset.action = "edit";
  edit.dataset.id = account.id;
  const remove = element("button", "card-action card-action--danger", "Удалить");
  remove.type = "button";
  remove.dataset.action = "delete";
  remove.dataset.id = account.id;
  actions.append(edit, remove);
  heading.append(actions);
  card.append(heading);

  const data = element("div", "account-card__data");
  const currency = isGoldGame ? "GOLD" : "₽";
  const balanceLabel = game.id === "pubgmobile" || game.id === "appgallery" ? "Баланс купона" : "Баланс";
  appendMeta(data, balanceLabel, `${new Intl.NumberFormat("ru-RU").format(account.balance)} ${currency}`);
  if (game.id === "blackrussia") {
    if (account.level !== undefined) appendMeta(data, "LVL", String(account.level));
    if (account.auto) appendMeta(data, "Авто", account.auto);
    if (account.server) appendMeta(data, "Сервер", account.server);
    if (account.description) appendMeta(data, "Описание", account.description);
  }
  appendPassword(data, account);
  if ((game.id === "pubgmobile" || game.id === "appgallery") && account.balance > 0) {
    appendCouponExpiry(data, account.expiry);
  }
  card.append(data);

  if (game.id === "appgallery") return card;

  const spendActions = element("div", "spend-actions");
  if (isGoldGame) {
    spendActions.classList.add("spend-actions--gold");
    const amount = element("input", "spend-input");
    amount.type = "number";
    amount.min = "1";
    amount.step = "1";
    amount.max = String(account.balance);
    amount.required = true;
    amount.placeholder = "GOLD";
    amount.setAttribute("aria-label", "Количество GOLD для списания");
    const spend = element("button", "spend-button spend-button--gold", "Списать GOLD");
    spend.type = "button";
    spend.dataset.action = "spend-gold";
    spend.dataset.id = account.id;
    spend.disabled = account.balance < 1;
    spendActions.append(amount, spend);
  } else {
    const amounts = game.id === "pubgmobile" ? PUBG_SPEND_AMOUNTS : SPEND_AMOUNTS;
    for (const amount of amounts) {
      const spend = element("button", "spend-button", `−${amount} ₽`);
      spend.type = "button";
      spend.dataset.action = "spend";
      spend.dataset.id = account.id;
      spend.dataset.amount = String(amount);
      spend.disabled = account.balance < amount;
      spendActions.append(spend);
    }
  }
  card.append(spendActions);
  return card;
}

function renderDatabase(game) {
  stageElement.classList.add("stage--database");
  stageElement.dataset.game = game.id;
  appView.classList.remove("app-view--home");
  appView.classList.add("app-view--database");
  const section = element("section", "database-view");
  const header = element("header", "database-header");
  const back = element("button", "icon-button");
  back.type = "button";
  back.dataset.action = "home";
  back.setAttribute("aria-label", "К выбору игры");
  const backArrow = element("span", "back-arrow");
  backArrow.setAttribute("aria-hidden", "true");
  back.append(backArrow);
  header.append(back, element("h1", "", game.name));
  if (game.id !== "pubgmobile") {
    const add = element("button", "primary-button", "+ Аккаунт");
    add.type = "button";
    add.dataset.action = "add";
    header.append(add);
  }
  section.append(header);
  const collectionId = accountCollectionId(game);
  const accounts = accountsForGame(game);
  if (accounts.length > 1) {
    const sortLabel = element("label", "account-sort");
    sortLabel.append(element("span", "", "Сортировка"));
    const sortSelect = element("select", "account-sort__select");
    sortSelect.setAttribute("aria-label", "Сортировка аккаунтов");
    for (const [value, label] of [
      ["added", "По мере добавления"],
      ["balance-asc", "Баланс: по возрастанию"],
      ["balance-desc", "Баланс: по убыванию"],
    ]) {
      const option = element("option", "", label);
      option.value = value;
      sortSelect.append(option);
    }
    sortSelect.value = accountSortModes[collectionId] || "added";
    sortSelect.addEventListener("change", () => {
      accountSortModes[collectionId] = sortSelect.value;
      renderDatabase(game);
    });
    sortLabel.append(sortSelect);
    section.append(sortLabel);
  }
  addStorageError(section);

  const list = element("div", "account-list");
  if (!accounts.length) {
    const message = game.id === "pubgmobile"
      ? "Добавьте аккаунт в AppGallery — он появится здесь."
      : "В этой базе пока нет аккаунтов.";
    list.append(element("div", "empty-state", message));
  } else {
    const sortMode = accountSortModes[collectionId] || "added";
    const sortedAccounts = sortMode === "added"
      ? accounts
      : accounts
        .map((account, index) => ({ account, index }))
        .sort((left, right) => {
          const balanceDifference = sortMode === "balance-asc"
            ? left.account.balance - right.account.balance
            : right.account.balance - left.account.balance;
          return balanceDifference || left.index - right.index;
        })
        .map(({ account }) => account);
    for (const account of sortedAccounts) list.append(renderAccount(account, game));
  }
  section.append(list);
  appView.replaceChildren(section);
}

function updateExpiryPreset(preset) {
  accountForm.dataset.expiryPreset = preset;
  for (const button of accountForm.querySelectorAll("[data-expiry-days]")) {
    button.setAttribute("aria-pressed", String(button.dataset.expiryDays === preset));
  }
}

function dateAfterDays(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function render() {
  const game = currentGame();
  if (game) renderDatabase(game);
  else renderHome();
}

function openAccountForm(account) {
  const game = currentGame();
  if (!game || (game.id === "pubgmobile" && !account)) return;
  const isGoldGame = game.id === "standoff2";
  const isBlackRussia = game.id === "blackrussia";
  const isAppGallery = game.id === "appgallery";
  accountForm.reset();
  gameFields.replaceChildren();
  accountForm.dataset.id = account ? account.id : "";
  if (account) formTitle.textContent = "Изменить аккаунт";
  else if (isAppGallery) formTitle.textContent = "Добавить аккаунт AppGallery";
  else if (isBlackRussia) formTitle.textContent = "Добавить аккаунт BLACK RUSSIA";
  else formTitle.textContent = "Добавить аккаунт";
  loginLabel.textContent = isGoldGame || isBlackRussia ? "Логин" : "Логин AppGallery";
  if (isGoldGame) balanceLabel.textContent = account ? "Баланс GOLD" : "Баланс GOLD (−20%)";
  else if (isBlackRussia) balanceLabel.textContent = "Сколько ₽ на балансе";
  else balanceLabel.textContent = "Баланс купона, ₽";
  formRow.hidden = false;
  balanceInput.required = true;
  expiryField.hidden = isGoldGame || isBlackRussia || game.id === "pubgmobile";
  formRow.classList.toggle("form-row--single", isGoldGame || isBlackRussia || game.id === "pubgmobile");
  loginInput.value = account ? account.login : "";
  balanceInput.value = account ? String(account.balance) : "0";
  expiryInput.value = isGoldGame ? "" : account ? account.expiry : "";
  updateExpiryPreset(isGoldGame ? "none" : account?.expiry ? "custom" : "none");
  if (isBlackRussia) {
    addGameField("level", "LVL", "number", account?.level, true);
    addGameField("auto", "Авто (если есть)", "text", account?.auto);
    addGameField("server", "Сервер", "text", account?.server, true);
    addGameField("description", "Краткое описание", "textarea", account?.description, false, true);
    addGameField("password", "Пароль", "password", account?.password, true, true);
  } else if (isAppGallery) {
    addGameField("password", "Пароль (необязательно)", "password", account?.password, false, true);
  }
  formError.textContent = "";
  accountDialog.showModal();
  loginInput.focus();
}

async function copyToClipboard(value, feedback, successMessage) {
  try {
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
      throw new Error("Буфер обмена недоступен.");
    }
    await navigator.clipboard.writeText(value);
    feedback.textContent = successMessage;
    feedback.classList.remove("copy-feedback--error");
  } catch (error) {
    feedback.textContent = "Не удалось скопировать.";
    feedback.classList.add("copy-feedback--error");
    console.error("Не удалось скопировать значение.", error);
  }
}

accountForm.addEventListener("click", (event) => {
  const button = event.target.closest("[data-expiry-days]");
  if (!button) return;
  const preset = button.dataset.expiryDays;
  if (preset === "none" || accountForm.dataset.expiryPreset === preset) {
    expiryInput.value = "";
    updateExpiryPreset("none");
    return;
  }
  expiryInput.value = dateAfterDays(Number(preset));
  updateExpiryPreset(preset);
});

appView.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.game) {
    location.hash = button.dataset.game;
    if (currentGame()?.id === button.dataset.game) render();
    return;
  }

  const game = currentGame();
  switch (button.dataset.action) {
    case "home":
      location.hash = "";
      render();
      break;
    case "copy-login":
    case "copy-password": {
      const account = accountsForGame(game).find(({ id }) => id === button.dataset.id);
      const card = button.closest(".account-card");
      const title = card && card.querySelector(".account-card__title");
      const feedback = title && title.querySelector(".copy-feedback");
      const isPassword = button.dataset.action === "copy-password";
      const value = isPassword ? account?.password : account?.login;
      if (value && feedback) {
        void copyToClipboard(value, feedback, isPassword ? "Пароль скопирован" : "Логин скопирован");
      }
      break;
    }
    case "add":
      if (game?.id !== "pubgmobile") openAccountForm();
      break;
    case "edit": {
      const account = accountsForGame(game).find(({ id }) => id === button.dataset.id);
      if (account) openAccountForm(account);
      break;
    }
    case "delete": {
      const collectionId = accountCollectionId(game);
      const accounts = database[collectionId];
      const account = accounts.find(({ id }) => id === button.dataset.id);
      if (!account || !window.confirm(`Удалить аккаунт ${account.login}?`)) break;
      const next = { ...database, [collectionId]: accounts.filter(({ id }) => id !== account.id) };
      if (persist(next)) render();
      break;
    }
    case "spend": {
      const amount = Number(button.dataset.amount);
      const collectionId = accountCollectionId(game);
      const accounts = database[collectionId];
      const account = accounts.find(({ id }) => id === button.dataset.id);
      if (!account || !Number.isFinite(amount) || account.balance < amount) break;
      const nextAccounts = accounts.map((item) =>
        item.id === account.id
          ? {
              ...item,
              balance: collectionId === "appgallery"
                ? normalizeCouponBalance(item.balance - amount)
                : item.balance - amount,
            }
          : item
      );
      if (persist({ ...database, [collectionId]: nextAccounts })) render();
      break;
    }
    case "spend-gold": {
      const collectionId = accountCollectionId(game);
      const accounts = database[collectionId];
      const account = accounts.find(({ id }) => id === button.dataset.id);
      const amountInput = button.closest(".spend-actions").querySelector(".spend-input");
      if (!account || !amountInput || !amountInput.reportValidity()) break;
      const amount = Number(amountInput.value);
      if (!Number.isInteger(amount) || amount < 1 || amount > account.balance) break;
      const nextAccounts = accounts.map((item) =>
        item.id === account.id ? { ...item, balance: item.balance - amount } : item
      );
      if (persist({ ...database, [collectionId]: nextAccounts })) render();
      break;
    }
  }
});

accountForm.addEventListener("submit", (event) => {
  event.preventDefault();
  formError.textContent = "";
  if (!accountForm.reportValidity()) return;
  const game = currentGame();
  const oldId = accountForm.dataset.id;
  if (!game || (game.id === "pubgmobile" && !oldId)) return;
  const collectionId = accountCollectionId(game);
  const login = loginInput.value.trim();
  const enteredBalance = Number(balanceInput.value);
  const isGoldGame = game.id === "standoff2";
  const previousAccount = oldId ? database[collectionId].find(({ id }) => id === oldId) : null;
  const balance = isGoldGame && !oldId
    ? Math.floor(enteredBalance * GOLD_CREDIT_RATE)
    : collectionId === "appgallery"
      ? normalizeCouponBalance(enteredBalance)
      : enteredBalance;
  const expiry = expiryInput.value;
  if (
    !login ||
    (!Number.isFinite(enteredBalance) || enteredBalance < 0) ||
    (expiry !== "" && !validDate(expiry))
  ) {
    formError.textContent = "Проверь заполнение полей.";
    return;
  }

  const account = {
    ...(previousAccount ?? {}),
    id: oldId || `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    login,
    balance,
    expiry,
  };
  if (game.id === "blackrussia") {
    account.level = Number(gameFields.querySelector('[name="level"]').value);
    account.auto = gameFields.querySelector('[name="auto"]').value.trim();
    account.server = gameFields.querySelector('[name="server"]').value.trim();
    account.description = gameFields.querySelector('[name="description"]').value.trim();
  }
  const passwordInput = gameFields.querySelector('[name="password"]');
  if (passwordInput) {
    if (passwordInput.value) account.password = passwordInput.value;
    else delete account.password;
  }
  const accounts = database[collectionId];
  const nextAccounts = oldId
    ? accounts.map((item) => item.id === oldId ? account : item)
    : [...accounts, account];
  if (persist({ ...database, [collectionId]: nextAccounts })) {
    accountDialog.close();
    render();
  }
});

accountDialog.addEventListener("click", (event) => {
  if (event.target.closest("[data-close-dialog]")) accountDialog.close();
});

accountDialog.addEventListener("close", () => {
  accountForm.reset();
  accountForm.dataset.id = "";
});

window.addEventListener("hashchange", render);
render();
window.setInterval(updateExpiryCountdowns, 60_000);

const DIGITAL_RAMP = ".:+*x%#$@0123456789";
const LOGO_GRID = 20;

function logoNoise(index, seed) {
  let value = (Math.imul(index + 1, 0x45d9f3b) ^ Math.imul(seed + 1, 0x27d4eb2d)) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

function renderDigitalLogo(canvas, source, glow, seed) {
  const image = new Image();
  image.onload = () => {
    const sample = document.createElement("canvas");
    sample.width = canvas.width;
    sample.height = canvas.height;
    const sampleContext = sample.getContext("2d", { willReadFrequently: true });
    sampleContext.imageSmoothingEnabled = true;
    sampleContext.drawImage(image, 0, 0, sample.width, sample.height);
    const pixels = sampleContext.getImageData(0, 0, sample.width, sample.height).data;
    const context = canvas.getContext("2d");
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim();
    const fontSize = Math.round(canvas.width / LOGO_GRID);
    const cellSize = canvas.width / LOGO_GRID;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.font = `700 ${fontSize}px ${family || "ui-monospace, monospace"}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.shadowColor = glow;
    context.shadowBlur = 4;
    context.globalAlpha = 0.94;

    for (let row = 0; row < LOGO_GRID; row++) {
      for (let column = 0; column < LOGO_GRID; column++) {
        let brightest = -1;
        let red = 0;
        let green = 0;
        let blue = 0;
        const startX = Math.floor(column * cellSize);
        const endX = Math.floor((column + 1) * cellSize);
        const startY = Math.floor(row * cellSize);
        const endY = Math.floor((row + 1) * cellSize);
        for (let y = startY; y < endY; y++) {
          for (let x = startX; x < endX; x++) {
            const index = (y * sample.width + x) * 4;
            const luma = 0.2126 * pixels[index] + 0.7152 * pixels[index + 1] + 0.0722 * pixels[index + 2];
            if (luma <= brightest) continue;
            brightest = luma;
            [red, green, blue] = [pixels[index], pixels[index + 1], pixels[index + 2]];
          }
        }
        const brightness = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
        const variation = logoNoise(row * LOGO_GRID + column, seed);
        const level = Math.max(0, Math.min(DIGITAL_RAMP.length - 1, Math.round(brightness * (DIGITAL_RAMP.length - 1) + (variation - 0.5) * 2)));
        context.fillStyle = `rgb(${red}, ${green}, ${blue})`;
        context.fillText(
          DIGITAL_RAMP[level],
          (column + 0.5) * canvas.width / LOGO_GRID,
          (row + 0.5) * canvas.height / LOGO_GRID
        );
      }
    }

    context.globalAlpha = 1;
    context.shadowBlur = 0;
  };
  image.onerror = () => console.error(`Не удалось загрузить логотип: ${source}`);
  image.src = source;
}

document.fonts.ready.then(() => {
  renderDigitalLogo(document.querySelector(".brand-mark--huawei"), "assets/huawei-appgallery.png", "#ff3b60", 3);
  renderDigitalLogo(document.querySelector(".brand-mark--arrows"), "assets/arrows-logo.png", "#3f9cff", 11);
});
