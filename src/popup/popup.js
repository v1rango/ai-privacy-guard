'use strict';

const DEFAULT_CATEGORIES = {
  emails: true,
  phones: true,
  apiKeys: true,
  cards: true,
  ips: true,
  custom: true,
};

const powerBtn = document.getElementById('powerBtn');
const totalMaskedEl = document.getElementById('totalMasked');
const statusWordEl = document.getElementById('statusWord');
const termForm = document.getElementById('termForm');
const termInput = document.getElementById('termInput');
const termList = document.getElementById('termList');
const checkboxes = [...document.querySelectorAll('input[data-cat]')];

let state = {
  enabled: true,
  categories: { ...DEFAULT_CATEGORIES },
  customTerms: [],
  totalMasked: 0,
};

function render() {
  powerBtn.classList.toggle('on', state.enabled);
  powerBtn.setAttribute('aria-checked', String(state.enabled));
  totalMaskedEl.textContent = String(state.totalMasked || 0);
  statusWordEl.textContent = state.enabled ? 'Active' : 'Paused';

  for (const cb of checkboxes) {
    const cat = cb.dataset.cat;
    cb.checked = state.categories[cat] !== false;
  }

  termList.replaceChildren();
  for (const term of state.customTerms) {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.setAttribute('dir', 'auto');
    chip.textContent = term;
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.textContent = '×';
    rm.setAttribute('aria-label', `Remove ${term}`);
    rm.addEventListener('click', async () => {
      try {
        state.customTerms = state.customTerms.filter((t) => t !== term);
        await chrome.storage.local.set({ customTerms: state.customTerms });
        render();
      } catch (_) {
        /* ignore storage errors */
      }
    });
    chip.appendChild(rm);
    termList.appendChild(chip);
  }
}

async function init() {
  try {
    const data = await chrome.storage.local.get(['enabled', 'categories', 'customTerms', 'totalMasked']);
    state = {
      enabled: data.enabled !== false,
      categories: { ...DEFAULT_CATEGORIES, ...(data.categories || {}) },
      customTerms: Array.isArray(data.customTerms) ? data.customTerms : [],
      totalMasked: Number(data.totalMasked) || 0,
    };
  } catch (_) {
    /* keep defaults */
  }
  render();
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.totalMasked) state.totalMasked = Number(changes.totalMasked.newValue) || 0;
  if (changes.enabled) state.enabled = changes.enabled.newValue !== false;
  if (changes.categories) state.categories = { ...DEFAULT_CATEGORIES, ...(changes.categories.newValue || {}) };
  if (changes.customTerms) state.customTerms = Array.isArray(changes.customTerms.newValue) ? changes.customTerms.newValue : [];
  render();
});

powerBtn.addEventListener('click', async () => {
  try {
    state.enabled = !state.enabled;
    await chrome.storage.local.set({ enabled: state.enabled });
    await chrome.runtime.sendMessage({ type: 'SYNC_BADGE' });
  } catch (_) {
    /* ignore */
  }
  render();
});

for (const cb of checkboxes) {
  cb.addEventListener('change', async () => {
    try {
      state.categories[cb.dataset.cat] = cb.checked;
      await chrome.storage.local.set({ categories: state.categories });
    } catch (_) {
      /* ignore */
    }
  });
}

termForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const value = termInput.value.trim();
  if (value.length < 2) return;
  if (!state.customTerms.some((t) => t.toLowerCase() === value.toLowerCase())) {
    try {
      state.customTerms.push(value);
      await chrome.storage.local.set({ customTerms: state.customTerms });
    } catch (_) {
      /* ignore */
    }
  }
  termInput.value = '';
  render();
});

void init();
