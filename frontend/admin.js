(function () {
  const API = '/api';
  const TOKEN_KEY = 'yadhron_admin_token';
  const ALLOWED_PAGES = [
    'index.html',
    'services.html',
    'courses.html',
    'projects.html',
    'products.html',
    'contact.html'
  ];

  function qs(sel, root = document) {
    return root.querySelector(sel);
  }

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function clearToken() {
    localStorage.removeItem(TOKEN_KEY);
  }

  function currentPageFromPath() {
    const name = window.location.pathname.split('/').pop();
    return ALLOWED_PAGES.includes(name) ? name : 'index.html';
  }

  function injectToolbar() {
    if (qs('#admin-toolbar')) return;

    const toolbar = document.createElement('div');
    toolbar.id = 'admin-toolbar';
    toolbar.className = 'admin-toolbar hidden';
    toolbar.innerHTML = `
      <span class="admin-label"><i class="fas fa-user-shield"></i> Admin Editing</span>
      <select id="admin-page-select" aria-label="Select page to edit"></select>
      <button id="admin-edit-btn" type="button">Edit Page</button>
      <button id="admin-save-btn" type="button" disabled>Save Changes</button>
      <button id="admin-logout-btn" type="button">Logout</button>
    `;
    document.body.appendChild(toolbar);

    const select = qs('#admin-page-select');
    ALLOWED_PAGES.forEach((page) => {
      const opt = document.createElement('option');
      opt.value = page;
      opt.textContent = page.replace('.html', '').replace(/^\w/, (c) => c.toUpperCase());
      select.appendChild(opt);
    });
    select.value = currentPageFromPath();

    select.addEventListener('change', () => {
      window.location.href = select.value;
    });

    qs('#admin-logout-btn').addEventListener('click', logout);

    qs('#admin-edit-btn').addEventListener('click', async () => {
      try {
        const mod = await import('./html-editor.js');
        window.YadhronEditor = mod;
        await mod.open(currentPageFromPath());
      } catch (err) {
        console.error(err);
        alert('Could not open the editor. Check the browser console for details.');
      }
    });

    qs('#admin-save-btn').addEventListener('click', () => {
      if (window.YadhronEditor && typeof window.YadhronEditor.save === 'function') {
        window.YadhronEditor.save();
      } else {
        alert('Open the editor first using “Edit Page”.');
      }
    });

    document.addEventListener('yadhron-editor-opened', () => {
      const btn = qs('#admin-save-btn');
      if (btn) btn.disabled = false;
    });

    document.addEventListener('yadhron-editor-closed', () => {
      const btn = qs('#admin-save-btn');
      if (btn) btn.disabled = true;
    });
  }

  async function verifySession() {
    const token = getToken();
    if (!token) return false;

    try {
      const res = await fetch(`${API}/auth/verify`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  function showToolbar() {
    injectToolbar();
    qs('#admin-toolbar')?.classList.remove('hidden');
    qs('#admin-login-btn')?.classList.add('hidden');
  }

  function hideToolbar() {
    qs('#admin-toolbar')?.classList.add('hidden');
    qs('#admin-login-btn')?.classList.remove('hidden');
  }

  function logout() {
    clearToken();
    if (window.YadhronEditor && typeof window.YadhronEditor.close === 'function') {
      window.YadhronEditor.close();
    }
    hideToolbar();
  }

  async function init() {
    injectToolbar();
    const valid = await verifySession();

    if (valid) {
      showToolbar();
    } else {
      clearToken();
      hideToolbar();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();