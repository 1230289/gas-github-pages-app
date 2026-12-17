/**
 * GAS × GitHub Pages アプリ フロントエンド（app.js）
 */

// デプロイした GAS ウェブアプリの /exec URL に書き換えてください
const GAS_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbweaRjMltCVv_CNWlQUE6cW7d8WKyWl_hDpwlVcwQstg_LzTeE1dO1cOcUoEZarrQRN/exec";
const STORAGE_KEY_API = "gas_app_api_key";

const dom = {
  body: document.body,
  apiKeyInput: document.getElementById("apiKeyInput"),
  apiKeySubmitBtn: document.getElementById("apiKeySubmitBtn"),
  apiKeyClearBtn: document.getElementById("apiKeyClearBtn"),
  dynamicArea: document.getElementById("dynamicArea"),
  subArea: document.getElementById("subArea"),
  storageStatusText: document.getElementById("storageStatusText"),
  roleStatusText: document.getElementById("roleStatusText"),
  statusMessage: document.getElementById("statusMessage")
};

const appState = {
  apiKey: "",
  role: "guest",
  data: {},
  isBusy: false
};

/**
 * サブエリア（#subArea）を確保する（HTMLになければ #dynamicArea 直後に生成）
 */
function ensureSubArea() {
  if (dom.subArea && document.body.contains(dom.subArea)) {
    return dom.subArea;
  }
  const existing = document.getElementById("subArea");
  if (existing) {
    dom.subArea = existing;
    return existing;
  }
  const section = document.createElement("section");
  section.id = "subArea";
  section.className = "panel dynamic-panel";
  section.setAttribute("aria-label", "サブ操作エリア");
  if (dom.dynamicArea && dom.dynamicArea.parentNode) {
    dom.dynamicArea.parentNode.insertBefore(section, dom.dynamicArea.nextSibling);
  } else {
    document.body.appendChild(section);
  }
  dom.subArea = section;
  return section;
}

function clearSubArea() {
  const subArea = document.getElementById("subArea");
  if (subArea) {
    subArea.innerHTML = "";
  }
}

/**
 * 初期化処理
 */
function init() {
  ensureSubArea();
  bindStaticEvents();
  bindDynamicDelegation();

  const savedKey = loadSavedApiKey();
  if (savedKey) {
    dom.apiKeyInput.value = savedKey;
    appState.apiKey = savedKey;
    updateStorageStatus(true);
    runGasAction("default", {});
  } else {
    updateStorageStatus(false);
    setStatus("APIキーを入力して「接続」を押してください。", "normal");
  }
}

function loadSavedApiKey() {
  try {
    const val = localStorage.getItem(STORAGE_KEY_API);
    return typeof val === "string" ? val.trim() : "";
  } catch (err) {
    return "";
  }
}

function saveApiKey(key) {
  try {
    if (key) {
      localStorage.setItem(STORAGE_KEY_API, key);
      updateStorageStatus(true);
    } else {
      localStorage.removeItem(STORAGE_KEY_API);
      updateStorageStatus(false);
    }
  } catch (err) {
    updateStorageStatus(false);
  }
}

function updateStorageStatus(isSaved) {
  dom.storageStatusText.textContent = isSaved ? "localStorage に保存済み" : "未保存";
}

function setStatus(message, mode = "normal") {
  dom.statusMessage.textContent = message;
  dom.statusMessage.classList.remove("is-error", "is-loading");
  if (mode === "error") {
    dom.statusMessage.classList.add("is-error");
  } else if (mode === "loading") {
    dom.statusMessage.classList.add("is-loading");
  }
}

function setBusy(busy) {
  appState.isBusy = busy;
  dom.apiKeySubmitBtn.disabled = busy;
  dom.apiKeyClearBtn.disabled = busy;
  document.querySelectorAll("#dynamicArea button, #subArea button").forEach((btn) => {
    btn.disabled = busy;
  });
}

/**
 * 固定UI（APIキー入力・消去）のイベント登録
 */
function bindStaticEvents() {
  dom.apiKeySubmitBtn.addEventListener("click", () => {
    const inputKey = dom.apiKeyInput.value.trim();
    if (!inputKey) {
      setStatus("APIキーを入力してください。", "error");
      return;
    }
    appState.apiKey = inputKey;
    saveApiKey(inputKey);
    runGasAction("default", {});
  });

  dom.apiKeyInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.apiKeySubmitBtn.click();
    }
  });

  dom.apiKeyClearBtn.addEventListener("click", () => {
    appState.apiKey = "";
    appState.role = "guest";
    appState.data = {};
    dom.apiKeyInput.value = "";
    dom.roleStatusText.textContent = "-";
    dom.body.dataset.theme = "guest";
    saveApiKey("");
    clearSubArea();
    dom.dynamicArea.innerHTML = "";
    const p = document.createElement("p");
    p.className = "placeholder-text";
    p.textContent = "APIキーを消去しました。新しいAPIキーを入力して接続してください。";
    dom.dynamicArea.appendChild(p);
    setStatus("APIキーを消去しました。", "normal");
  });
}

/**
 * GAS 送信共通関数（Content-Type: text/plain;charset=utf-8 で JSON ボディ送信）
 */
async function callGasApi(action, apiKey, params = {}) {
  const payload = {
    action,
    apiKey,
    params
  };

  const response = await fetch(GAS_WEB_APP_URL, {
    method: "POST",
    headers: {
      "Content-Type": "text/plain;charset=utf-8"
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error(`HTTPエラーが発生しました（ステータス: ${response.status}）`);
  }

  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch (err) {
    throw new Error("GASからのレスポンスJSONを解析できませんでした。");
  }

  if (!json || typeof json !== "object") {
    throw new Error("GASからのレスポンス形式が不正です。");
  }

  return json;
}

/**
 * GAS アクション実行とレスポンス反映
 */
async function runGasAction(action, params = {}) {
  const apiKey = appState.apiKey || dom.apiKeyInput.value.trim();
  if (!apiKey) {
    setStatus("APIキーが設定されていません。", "error");
    return;
  }

  setBusy(true);
  setStatus(`送信中（action: ${action}）...`, "loading");

  try {
    const res = await callGasApi(action, apiKey, params);

    if (res.role) {
      appState.role = res.role;
      dom.roleStatusText.textContent = res.role;
    }
    if (res.theme) {
      dom.body.dataset.theme = res.theme;
    }
    if (res.data && typeof res.data === "object") {
      appState.data = {
        ...appState.data,
        ...res.data
      };
    }

    if (!res.ok) {
      setStatus(res.message || "処理に失敗しました。", "error");
      if (Array.isArray(res.elements) && (res.renderMode || "replace") === "replace") {
        renderElements(res.elements);
      }
      return;
    }

    const renderMode = res.renderMode || "replace";
    if (renderMode === "none") {
      setStatus(res.message || "完了しました。", "normal");
      return;
    }

    // 既定: "replace"（default 時はサブエリアをリセットしてメインエリアを描画）
    if (action === "default") {
      clearSubArea();
    }
    if (Array.isArray(res.elements)) {
      renderElements(res.elements);
    }
    setStatus(res.message || "画面を更新しました。", "normal");
  } catch (err) {
    setStatus(err && err.message ? err.message : "通信エラーが発生しました。", "error");
  } finally {
    setBusy(false);
  }
}

/**
 * elements 配列から DOM を順次生成・配置
 */
function renderElements(elements) {
  ensureSubArea();

  const targetsToClear = new Set();
  elements.forEach((item) => {
    if (item && typeof item.target === "string" && item.target.trim()) {
      targetsToClear.add(item.target.trim());
    }
  });

  targetsToClear.forEach((selector) => {
    const container = document.querySelector(selector);
    if (container) {
      container.innerHTML = "";
    }
  });

  elements.forEach((item) => {
    if (!item || typeof item.tag !== "string" || typeof item.target !== "string") {
      return;
    }
    const targetEl = document.querySelector(item.target);
    if (!targetEl) {
      return;
    }

    const el = createElementFromSpec(item);
    if (el) {
      targetEl.appendChild(el);
    }
  });
}

function applyClasses(el, cls) {
  if (!cls) return;
  if (Array.isArray(cls)) {
    cls.forEach((c) => {
      if (typeof c === "string" && c.trim()) {
        el.classList.add(c.trim());
      }
    });
  } else if (typeof cls === "string") {
    cls.split(/\s+/).forEach((c) => {
      if (c) el.classList.add(c);
    });
  }
}

function createElementFromSpec(spec) {
  const tag = spec.tag.toLowerCase();

  if (tag === "table") {
    return createTableElement(spec);
  }

  const el = document.createElement(tag);

  if (spec.id) el.id = String(spec.id);
  applyClasses(el, spec.class);

  if (spec.name) el.setAttribute("name", String(spec.name));
  if (spec.action) el.setAttribute("data-action", String(spec.action));
  if (spec.params && typeof spec.params === "object") {
    el.setAttribute("data-params", JSON.stringify(spec.params));
  }
  if (Array.isArray(spec.collectIds)) {
    const ids = spec.collectIds.filter((id) => typeof id === "string" && id.trim() !== "");
    if (ids.length > 0) {
      el.setAttribute("data-collect-ids", JSON.stringify(ids));
    }
  }

  if (tag === "input") {
    el.type = spec.type ? String(spec.type) : "text";
    if (spec.placeholder !== undefined) el.placeholder = String(spec.placeholder);
    if (spec.value !== undefined) el.value = String(spec.value);
  } else if (tag === "button") {
    el.type = "button";
    el.textContent = spec.label !== undefined ? String(spec.label) : "";
  } else if (tag === "select") {
    if (Array.isArray(spec.options)) {
      populateSelectOptions(el, spec.options, spec.value);
    }
  } else if (tag === "option") {
    el.textContent = spec.label !== undefined ? String(spec.label) : "";
    if (spec.value !== undefined) el.value = String(spec.value);
  } else if (spec.label !== undefined) {
    el.textContent = String(spec.label);
  }

  return el;
}

function populateSelectOptions(selectEl, options, selectedValue = "") {
  selectEl.innerHTML = "";
  options.forEach((opt) => {
    const optionEl = document.createElement("option");
    optionEl.textContent = opt.label !== undefined ? String(opt.label) : "";
    optionEl.value = opt.value !== undefined ? String(opt.value) : "";
    if (selectedValue !== undefined && String(opt.value) === String(selectedValue)) {
      optionEl.selected = true;
    }
    selectEl.appendChild(optionEl);
  });
}

function createTableElement(spec) {
  const table = document.createElement("table");
  if (spec.id) table.id = String(spec.id);
  applyClasses(table, spec.class);

  if (Array.isArray(spec.headers) && spec.headers.length > 0) {
    const thead = document.createElement("thead");
    const tr = document.createElement("tr");
    spec.headers.forEach((h) => {
      const th = document.createElement("th");
      th.textContent = h !== undefined && h !== null ? String(h) : "";
      tr.appendChild(th);
    });
    thead.appendChild(tr);
    table.appendChild(thead);
  }

  const tbody = document.createElement("tbody");
  if (Array.isArray(spec.rows)) {
    spec.rows.forEach((row) => {
      const tr = document.createElement("tr");
      if (Array.isArray(row)) {
        row.forEach((cell) => {
          const td = document.createElement("td");
          td.textContent = cell !== undefined && cell !== null ? String(cell) : "";
          tr.appendChild(td);
        });
      }
      tbody.appendChild(tr);
    });
  }
  table.appendChild(tbody);

  return table;
}

/**
 * 動的エリア・サブエリア内の入力値収集ヘルパー（name 基準）
 */
function collectDynamicValues() {
  const values = {};
  document.querySelectorAll("#dynamicArea input[name], #dynamicArea select[name], #subArea input[name], #subArea select[name]").forEach((field) => {
    values[field.name] = field.value;
  });
  return values;
}

/**
 * 指定された要素ID配列から各要素の value を収集する
 */
function collectValuesByIds(ids) {
  const values = {};
  if (!Array.isArray(ids)) return values;

  ids.forEach((id) => {
    if (typeof id !== "string" || !id) return;
    const field = document.getElementById(id);
    if (field && "value" in field) {
      values[id] = field.value;
    }
  });

  return values;
}

function parseDataParams(targetEl) {
  const raw = targetEl.getAttribute("data-params");
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (err) {
    return {};
  }
}

function parseCollectIds(targetEl) {
  const raw = targetEl.getAttribute("data-collect-ids");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch (err) {
    return null;
  }
}

/**
 * イベントデリゲーション（click / change）
 */
function bindDynamicDelegation() {
  const handleContainerClick = (e) => {
    if (appState.isBusy) return;
    const actionEl = e.target.closest("[data-action]");
    if (!actionEl) return;
    if (actionEl.tagName === "SELECT") return;

    const action = actionEl.getAttribute("data-action");
    dispatchAction(action, actionEl, e);
  };

  const handleContainerChange = (e) => {
    if (appState.isBusy) return;
    const actionEl = e.target.closest("[data-action]");
    if (!actionEl) return;

    const action = actionEl.getAttribute("data-action");
    dispatchAction(action, actionEl, e);
  };

  dom.dynamicArea.addEventListener("click", handleContainerClick);
  dom.dynamicArea.addEventListener("change", handleContainerChange);

  const subArea = ensureSubArea();
  subArea.addEventListener("click", handleContainerClick);
  subArea.addEventListener("change", handleContainerChange);
}

/**
 * action 振り分け（画面内完結／GAS通信／未登録）
 */
const localActionHandlers = {
  changeMajorCategory(actionEl) {
    const selectedMajor = actionEl.value;
    const minorSelect = document.getElementById("minorCategorySelect");
    if (!minorSelect) return;

    const map = (appState.data && appState.data.minorCategoryMap) || {};
    const options = map[selectedMajor] || [
      { label: selectedMajor ? "該当する中分類なし" : "先に大分類を選択", value: "" }
    ];
    populateSelectOptions(minorSelect, options, "");
    setStatus(selectedMajor ? `大分類「${selectedMajor}」を選択しました（画面内処理）。` : "大分類を未選択に戻しました。", "normal");
  },
  closeUserAdmin() {
    clearSubArea();
    setStatus("ユーザー管理を閉じました。", "normal");
  }
};

const remoteActionHandlers = {
  default(actionEl) {
    return { ...parseDataParams(actionEl) };
  },
  ping(actionEl) {
    return { ...parseDataParams(actionEl), clientTime: new Date().toISOString() };
  },
  submitCategory(actionEl) {
    const values = collectDynamicValues();
    return {
      ...parseDataParams(actionEl),
      majorCategorySelect: values.majorCategory || "",
      minorCategorySelect: values.minorCategory || ""
    };
  },
  openUserAdmin(actionEl) {
    return { ...parseDataParams(actionEl) };
  },
  addUser(actionEl) {
    const values = collectDynamicValues();
    return {
      ...parseDataParams(actionEl),
      newUserMemoInput: values.memo || "",
      newUserRoleSelect: values.role || "user"
    };
  },
  deleteUser(actionEl) {
    const values = collectDynamicValues();
    const params = parseDataParams(actionEl);
    return {
      ...params,
      targetKeyInput: params.targetKey || values.targetKey || ""
    };
  },
  // add1217
  action1(actionEl) {
    return {...parseDataParams(actionEl) };
  }
  // end add1217
};

function dispatchAction(action, actionEl, event) {
  if (!action) return;

  if (Object.prototype.hasOwnProperty.call(localActionHandlers, action)) {
    localActionHandlers[action](actionEl, event);
    return;
  }

  const collectIds = parseCollectIds(actionEl);
  if (collectIds && collectIds.length > 0) {
    const baseParams = parseDataParams(actionEl);
    const collected = collectValuesByIds(collectIds);
    runGasAction(action, {
      ...baseParams,
      ...collected
    });
    return;
  }

  if (Object.prototype.hasOwnProperty.call(remoteActionHandlers, action)) {
    const params = remoteActionHandlers[action](actionEl, event);
    runGasAction(action, params);
    return;
  }

  setStatus(`未登録の操作（action: ${action}）です。`, "error");
}

init();
