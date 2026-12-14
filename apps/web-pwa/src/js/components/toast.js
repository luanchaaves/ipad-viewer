/**
 * NEXUS — Toast Notification & Action Execution System
 * Replaces all mock alerts with real-time UI feedback, spinners, and error handling.
 */

let toastContainer = null;

function getToastContainer() {
  if (!toastContainer) {
    toastContainer = document.getElementById('nexus-toast-container');
    if (!toastContainer) {
      toastContainer = document.createElement('div');
      toastContainer.id = 'nexus-toast-container';
      toastContainer.style.cssText = `
        position: fixed;
        bottom: 24px;
        right: 24px;
        z-index: 99999;
        display: flex;
        flex-direction: column;
        gap: 10px;
        pointer-events: none;
      `;
      document.body.appendChild(toastContainer);
    }
  }
  return toastContainer;
}

export function showToast(message, type = 'info', durationMs = 3500) {
  const container = getToastContainer();
  const toast = document.createElement('div');
  
  const colors = {
    info: 'background: #1e293b; border-left: 4px solid #38bdf8; color: #f8fafc;',
    success: 'background: #1e293b; border-left: 4px solid #22c55e; color: #f8fafc;',
    error: 'background: #1e293b; border-left: 4px solid #ef4444; color: #f8fafc;',
    warning: 'background: #1e293b; border-left: 4px solid #f59e0b; color: #f8fafc;'
  };

  const icons = {
    info: 'ℹ️',
    success: '✅',
    error: '❌',
    warning: '⚠️'
  };

  toast.style.cssText = `
    ${colors[type] || colors.info}
    padding: 12px 18px;
    border-radius: 8px;
    box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.5), 0 8px 10px -6px rgba(0, 0, 0, 0.5);
    font-size: 14px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    display: flex;
    align-items: center;
    gap: 10px;
    pointer-events: auto;
    opacity: 0;
    transform: translateY(12px);
    transition: opacity 0.25s ease, transform 0.25s ease;
    min-width: 260px;
    max-width: 420px;
  `;

  toast.innerHTML = `
    <span>${icons[type] || 'ℹ️'}</span>
    <div style="flex: 1; line-height: 1.4;">${message}</div>
    <button style="background: none; border: none; color: #94a3b8; cursor: pointer; font-size: 16px; padding: 0 4px;" onclick="this.parentElement.remove()">✕</button>
  `;

  container.appendChild(toast);

  // Trigger animation
  requestAnimationFrame(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateY(0)';
  });

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(12px)';
    setTimeout(() => toast.remove(), 300);
  }, durationMs);
}

export async function executeAction(actionKey, params = {}, btnElement = null) {
  let originalHtml = '';
  if (btnElement) {
    btnElement.disabled = true;
    originalHtml = btnElement.innerHTML;
    btnElement.innerHTML = `<span class="spinner" style="display:inline-block; width:12px; height:12px; border:2px solid #38bdf8; border-top-color:transparent; border-radius:50%; animation:spin 0.6s linear infinite; margin-right:6px;"></span> Executing...`;
  }

  try {
    const token = localStorage.getItem('nexus_auth_token') || localStorage.getItem('nexus_token');
    const res = await fetch('/api/v1/actions/execute', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ actionKey, params })
    });

    const data = await res.json();
    if (res.ok && data.success) {
      showToast(data.message || `Action ${actionKey} executed successfully`, 'success');
      return { success: true, data };
    } else {
      showToast(data.error || `Execution failed for ${actionKey}`, 'error');
      return { success: false, error: data.error };
    }
  } catch (err) {
    showToast(`Network error: ${err.message}`, 'error');
    return { success: false, error: err.message };
  } finally {
    if (btnElement) {
      btnElement.disabled = false;
      btnElement.innerHTML = originalHtml;
    }
  }
}

export function confirmAction(title, message, onConfirm) {
  const modal = document.createElement('div');
  modal.style.cssText = `
    position: fixed;
    top: 0; left: 0; right: 0; bottom: 0;
    background: rgba(0, 0, 0, 0.75);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 100000;
  `;

  modal.innerHTML = `
    <div style="background: #0f172a; border: 1px solid #334155; border-radius: 12px; padding: 24px; max-width: 400px; width: 90%; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.7);">
      <h3 style="margin: 0 0 12px 0; color: #f8fafc; font-size: 18px;">${title}</h3>
      <p style="margin: 0 0 20px 0; color: #94a3b8; font-size: 14px; line-height: 1.5;">${message}</p>
      <div style="display: flex; justify-content: flex-end; gap: 10px;">
        <button id="nexus-confirm-cancel" class="btn" style="padding: 8px 16px; min-height: 38px;">Cancel</button>
        <button id="nexus-confirm-ok" class="btn btn-primary" style="padding: 8px 16px; min-height: 38px;">Confirm</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  modal.querySelector('#nexus-confirm-cancel').onclick = () => modal.remove();
  modal.querySelector('#nexus-confirm-ok').onclick = () => {
    modal.remove();
    onConfirm();
  };
}

// Expose globally for HTML view triggers
if (typeof window !== 'undefined') {
  window.nexusToast = showToast;
  window.nexusAction = executeAction;
  window.nexusConfirm = confirmAction;
}
