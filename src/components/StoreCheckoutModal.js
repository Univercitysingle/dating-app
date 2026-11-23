import React, { useEffect, useRef } from 'react';

const StoreCheckoutModal = ({ title, checkoutHtml, onClose }) => {
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previousFocus = document.activeElement;
    const dialog = dialogRef.current;
    const selector = 'button:not([disabled]), iframe, a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const focusable = dialog ? Array.from(dialog.querySelectorAll(selector)) : [];
    (focusable[0] || dialog)?.focus();
    const handleKeyDown = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;
      const items = Array.from(dialog.querySelectorAll(selector));
      if (!items.length) { event.preventDefault(); dialog.focus(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-2 sm:p-4"
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Secure payment checkout'}
    >
      <section className="flex h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-gray-200 px-4 py-3 sm:px-6">
          <div>
            <h2 className="text-lg font-bold text-gray-900">{title || 'Secure checkout'}</h2>
            <p className="text-xs text-gray-500">Complete your payment in this window.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100"
            aria-label="Close checkout"
          >
            Close
          </button>
        </header>
        <div className="min-h-0 flex-1 bg-white">
          <iframe
            title="IPG secure payment"
            srcDoc={checkoutHtml}
            className="h-full w-full border-0"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="payment *"
          />
        </div>
        <footer className="shrink-0 border-t border-gray-200 px-4 py-2 text-center text-xs text-gray-500">
          Keep this window open until the payment gateway returns a result.
        </footer>
      </section>
    </div>
  );
};

export default StoreCheckoutModal;
