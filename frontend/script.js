(function () {
  // Mobile navigation
  const toggle = document.getElementById('nav-toggle');
  const links = document.getElementById('nav-links');

  if (toggle && links) {
    toggle.addEventListener('click', () => {
      links.classList.toggle('open');
      const icon = toggle.querySelector('i');
      if (icon) {
        icon.classList.toggle('fa-bars');
        icon.classList.toggle('fa-xmark');
      }
    });
  }

  // Footer year
  const yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  // Contact form
  const form = document.getElementById('contact-form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const status = document.getElementById('form-status');
      const btn = form.querySelector('button[type="submit"]');
      const data = Object.fromEntries(new FormData(form).entries());

      if (status) {
        status.textContent = 'Sending…';
        status.className = 'form-status';
      }
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Sending…';
      }

      try {
        const res = await fetch('/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data)
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Could not send message');

        if (status) {
          status.textContent = 'Thank you! Your enquiry has been received. We respond within 24 hours.';
          status.className = 'form-status success';
        }
        form.reset();
      } catch (err) {
        if (status) {
          status.textContent = err.message;
          status.className = 'form-status error';
        }
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = 'Send Enquiry';
        }
      }
    });
  }
})();