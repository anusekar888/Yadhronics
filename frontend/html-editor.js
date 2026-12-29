import { parse } from 'https://cdn.jsdelivr.net/npm/parse5@8.1.1/+esm';

const API = '/api';
const TOKEN_KEY = 'yadhron_admin_token';

let editor = null;
let overlay = null;
let iframe = null;
let saveBtn = null;
let currentPage = '';
let dirty = false;
let ranges = [];
let clickHandler = null;
let previewDebounce = null;
let activeMark = null;
let activeLineHandle = null;
let syncing = false;

function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

function loadCss(href) {
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = resolve;
    link.onerror = reject;
    document.head.appendChild(link);
  });
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.body.appendChild(script);
  });
}

async function ensureCodeMirror() {
  if (window.CodeMirror) return;

  await loadCss('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/codemirror.min.css');
  await loadCss('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/theme/material-darker.min.css');
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/codemirror.min.js');
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/xml/xml.min.js');
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/javascript/javascript.min.js');
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/css/css.min.js');
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/htmlmixed/htmlmixed.min.js');
}

function showToast(message, type = 'info') {
  let toast = document.querySelector('.editor-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'editor-toast';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.className = `editor-toast show ${type}`;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    toast.classList.remove('show');
  }, 4000);
}

function createOverlay() {
  overlay = document.createElement('div');
  overlay.id = 'html-editor-overlay';
  overlay.className = 'editor-overlay';
  overlay.innerHTML = `
    <div class="editor-header">
      <div class="editor-title">
        <i class="fas fa-code"></i> Editing: <span id="editor-page-name"></span>
      </div>
      <div class="editor-actions">
        <button id="editor-save-btn" type="button" class="btn-save">Save Changes</button>
        <button id="editor-close-btn" type="button">Close Editor</button>
      </div>
    </div>
    <div class="editor-split">
      <div class="editor-preview-pane">
        <div class="pane-label">
          <i class="fas fa-eye"></i> Live Preview — click any element to locate its HTML, or click and type to edit
        </div>
        <iframe id="editor-preview-frame" sandbox="allow-same-origin" title="Live website preview"></iframe>
      </div>
      <div class="editor-code-pane">
        <div class="pane-label"><i class="fas fa-code"></i> HTML Source</div>
        <div id="editor-codemirror"></div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  iframe = overlay.querySelector('#editor-preview-frame');
  saveBtn = overlay.querySelector('#editor-save-btn');

  overlay.querySelector('#editor-close-btn').addEventListener('click', close);
  saveBtn.addEventListener('click', save);
}

async function fetchPage(page) {
  const res = await fetch(`${API}/html/${encodeURIComponent(page)}`, {
    headers: { Authorization: `Bearer ${getToken()}` }
  });

  if (res.status === 401) {
    localStorage.removeItem(TOKEN_KEY);
    window.location.href = 'login.html';
    throw new Error('Session expired');
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to load page');
  }

  const data = await res.json();
  return data.html;
}

function walkParse5(node, list) {
  if (node.tagName) {
    const loc = node.sourceCodeLocation;
    if (loc && typeof loc.startOffset === 'number') {
      const start = loc.startOffset;
      let end = loc.endOffset;

      if (typeof end !== 'number') {
        if (loc.endTag && typeof loc.endTag.endOffset === 'number') {
          end = loc.endTag.endOffset;
        } else if (loc.startTag && typeof loc.startTag.endOffset === 'number') {
          end = loc.startTag.endOffset;
        } else {
          end = start + 1;
        }
      }

      list.push({ start, end, tag: node.tagName });
    } else {
      list.push(null);
    }
  }

  if (node.childNodes) {
    for (const child of node.childNodes) {
      walkParse5(child, list);
    }
  }
}

function computeRanges(html) {
  const doc = parse(html, { sourceCodeLocationInfo: true });
  const list = [];
  walkParse5(doc, list);
  return list;
}

function clearCodeHighlights() {
  if (activeMark) {
    activeMark.clear();
    activeMark = null;
  }
  if (activeLineHandle && editor) {
    editor.removeLineClass(activeLineHandle, 'background', 'yadhron-code-line');
    activeLineHandle = null;
  }
}

function attachPreviewSelection() {
  if (!iframe || !iframe.contentDocument) return;

  const doc = iframe.contentDocument;

  doc.querySelectorAll('*').forEach((el, idx) => {
    el.setAttribute('data-yadhron-id', String(idx));
  });

  // Make the preview directly editable
  if (doc.body) {
    doc.body.setAttribute('contenteditable', 'true');
    doc.body.style.outline = 'none';
    doc.body.style.minHeight = '100vh';
  }
  doc.removeEventListener('input', onPreviewInput);
  doc.addEventListener('input', onPreviewInput);

  if (clickHandler) {
    doc.removeEventListener('click', clickHandler);
  }

  clickHandler = (e) => {
    const target = e.target.closest ? e.target.closest('[data-yadhron-id]') : null;
    if (!target) return;

    const id = Number(target.getAttribute('data-yadhron-id'));

    ranges = computeRanges(editor.getValue());
    const range = ranges[id];

    if (!range) {
      showToast('Could not locate this element in the source.', 'error');
      return;
    }

    const start = editor.posFromIndex(range.start);
    const end = editor.posFromIndex(range.end);

    clearCodeHighlights();

    editor.setSelection(start, end);

    activeMark = editor.markText(start, end, {
      className: 'yadhron-code-highlight'
    });

    activeLineHandle = editor.addLineClass(start.line, 'background', 'yadhron-code-line');

    editor.scrollIntoView({ line: start.line, ch: start.ch }, 150);
    editor.scrollIntoView({ line: end.line, ch: end.ch }, 150);

    doc.querySelectorAll('.yadhron-selected').forEach((el) => {
      el.classList.remove('yadhron-selected');
    });
    target.classList.add('yadhron-selected');

    let style = doc.getElementById('yadhron-selection-style');
    if (!style) {
      style = doc.createElement('style');
      style.id = 'yadhron-selection-style';
      style.textContent = '.yadhron-selected { outline: 3px solid #00d4ff !important; outline-offset: 2px !important; }';
      doc.head.appendChild(style);
    }
  };

  doc.addEventListener('click', clickHandler);
}

function onPreviewInput() {
  if (syncing) return;
  syncing = true;

  try {
    const doc = iframe.contentDocument;

    doc.querySelectorAll('[data-yadhron-id]').forEach((el) => {
      el.removeAttribute('data-yadhron-id');
    });
    doc.querySelectorAll('.yadhron-selected').forEach((el) => {
      el.classList.remove('yadhron-selected');
    });
    const styleEl = doc.getElementById('yadhron-selection-style');
    if (styleEl) styleEl.remove();

    clearCodeHighlights();

    const html = '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
    editor.setValue(html);

    doc.querySelectorAll('*').forEach((el, i) => {
      el.setAttribute('data-yadhron-id', String(i));
    });
  } finally {
    syncing = false;
  }
}

function renderPreview() {
  if (!iframe || !editor) return;
  iframe.srcdoc = editor.getValue();
}

function onEditorChange() {
  if (syncing) return;
  dirty = true;
  updateSaveState();

  clearTimeout(previewDebounce);
  previewDebounce = setTimeout(() => {
    renderPreview();
  }, 500);
}

function updateSaveState() {
  if (!saveBtn) return;
  saveBtn.textContent = dirty ? 'Save Changes *' : 'Save Changes';
  saveBtn.classList.toggle('dirty', dirty);
}

function beforeUnload(e) {
  if (dirty) {
    e.preventDefault();
    e.returnValue = '';
  }
}

export async function open(page) {
  if (overlay) {
    close();
  }

  currentPage = page;
  dirty = false;
  syncing = false;

  await ensureCodeMirror();

  const html = await fetchPage(page);

  createOverlay();

  overlay.querySelector('#editor-page-name').textContent = page;
  overlay.classList.add('open');
  document.body.style.overflow = 'hidden';

  editor = CodeMirror(document.getElementById('editor-codemirror'), {
    value: html,
    mode: 'htmlmixed',
    theme: 'material-darker',
    lineNumbers: true,
    lineWrapping: true,
    indentUnit: 2,
    tabSize: 2,
    viewportMargin: Infinity
  });

  editor.on('change', onEditorChange);

  iframe.addEventListener('load', attachPreviewSelection);
  renderPreview();

  window.addEventListener('beforeunload', beforeUnload);
  document.dispatchEvent(new CustomEvent('yadhron-editor-opened'));
}

export async function save() {
  if (!editor || !saveBtn) return;

  const html = editor.getValue();
  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving…';

  try {
    const res = await fetch(`${API}/html/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getToken()}`
      },
      body: JSON.stringify({ page: currentPage, html })
    });

    const data = await res.json().catch(() => ({}));

    if (res.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      window.location.href = 'login.html';
      throw new Error('Session expired');
    }

    if (!res.ok) {
      throw new Error(data.error || 'Save failed');
    }

    dirty = false;
    updateSaveState();
    showToast(`Saved ${currentPage} · backup: ${data.backup}`, 'success');
  } catch (err) {
    showToast(err.message || 'Could not save changes.', 'error');
  } finally {
    saveBtn.disabled = false;
  }
}

export function close() {
  if (!overlay) return;

  if (dirty) {
    const ok = confirm('You have unsaved changes. Close the editor anyway?');
    if (!ok) return;
  }

  overlay.classList.remove('open');
  const el = overlay;
  overlay = null;

  setTimeout(() => {
    el.remove();
  }, 300);

  document.body.style.overflow = '';
  dirty = false;
  syncing = false;
  editor = null;
  ranges = [];
  clickHandler = null;
  activeMark = null;
  activeLineHandle = null;

  window.removeEventListener('beforeunload', beforeUnload);
  document.dispatchEvent(new CustomEvent('yadhron-editor-closed'));
}