/**
 * Robust cross-browser clipboard utility with support for both
 * Secure Contexts (HTTPS, localhost) and Non-Secure Contexts (HTTP on local LAN IP).
 * Mobile browsers (iOS Safari, Android Chrome) block navigator.clipboard on plain HTTP IP addresses,
 * so a textarea fallback with document.execCommand('copy') is mandatory for LAN web apps.
 */

export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  // 1. Try modern async Clipboard API if supported and available in the current context
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      // In insecure contexts or permissions blocked, fall back immediately to execCommand
      console.warn('navigator.clipboard.writeText failed, trying execCommand fallback:', err);
    }
  }

  // 2. Fallback: document.execCommand('copy') via temporary hidden textarea
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;

      // Prevent scrolling on mobile iOS
      textarea.style.position = 'fixed';
      textarea.style.top = '0';
      textarea.style.left = '0';
      textarea.style.width = '2em';
      textarea.style.height = '2em';
      textarea.style.padding = '0';
      textarea.style.border = 'none';
      textarea.style.outline = 'none';
      textarea.style.boxShadow = 'none';
      textarea.style.background = 'transparent';
      textarea.style.opacity = '0.01';
      textarea.setAttribute('readonly', '');

      document.body.appendChild(textarea);

      // iOS Safari requires setSelectionRange
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, text.length);

      const successful = document.execCommand('copy');
      document.body.removeChild(textarea);

      return successful;
    } catch (fallbackErr) {
      console.error('execCommand copy fallback failed:', fallbackErr);
      return false;
    }
  }

  return false;
}
