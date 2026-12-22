import { useEffect, useRef } from 'react';

interface UseBarcodeScannerOptions {
  onScan: (data: string) => void;
  onSingleDigit?: (digit: string) => void;
  timeout?: number;
  singleDigitDelay?: number;
}

function extractDigitKey(e: KeyboardEvent): string | null {
  if (e.ctrlKey || e.altKey || e.metaKey) return null;

  if (e.key && e.key.length === 1 && e.key >= '0' && e.key <= '9') {
    return e.key;
  }

  // Fallback for older Android TV / signage WebViews or IMEs where e.key is 'Unidentified', 'Process', or empty
  if (!e.shiftKey && (!e.key || e.key === 'Unidentified' || e.key === 'Process')) {
    const code = e.keyCode || e.which;
    if (code >= 48 && code <= 57) {
      return String(code - 48);
    }
    if (code >= 96 && code <= 105) {
      return String(code - 96);
    }
    if (e.code) {
      const match = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
      if (match) return match[1];
    }
  }

  return null;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement) return !target.readOnly && !target.disabled;
  if (target instanceof HTMLInputElement) {
    if (target.readOnly || target.disabled) return false;
    const nonTextTypes = ['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file'];
    return !nonTextTypes.includes(target.type);
  }
  return false;
}

export function useBarcodeScanner({
  onScan,
  onSingleDigit,
  timeout = 500,
  singleDigitDelay = 250,
}: UseBarcodeScannerOptions) {
  const bufferRef = useRef<string>('');
  const lastKeyTimeRef = useRef<number>(0);
  const pendingDigitTimerRef = useRef<number | null>(null);
  const onScanRef = useRef(onScan);
  const onSingleDigitRef = useRef(onSingleDigit);

  // Keep the latest callbacks in refs to avoid effect re-runs
  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    onSingleDigitRef.current = onSingleDigit;
  }, [onSingleDigit]);

  useEffect(() => {
    const clearPendingDigitTimer = () => {
      if (pendingDigitTimerRef.current !== null) {
        window.clearTimeout(pendingDigitTimerRef.current);
        pendingDigitTimerRef.current = null;
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const digit = extractDigitKey(e);

      // Ignore key auto-repeat on digit keys so holding a TV remote or keyboard button doesn't cancel or double-toggle
      if (e.repeat && digit !== null) {
        return;
      }

      const currentTime = Date.now();

      // Reset buffer if time between keystrokes exceeds timeout
      if (currentTime - lastKeyTimeRef.current > timeout) {
        bufferRef.current = '';
      }

      // When Enter is pressed, trigger callback if buffer has data
      if (e.key === 'Enter') {
        clearPendingDigitTimer();
        lastKeyTimeRef.current = currentTime;
        e.preventDefault();
        if (bufferRef.current.length > 0) {
          onScanRef.current(bufferRef.current);
          bufferRef.current = ''; // Clear buffer immediately after scan
        }
        return;
      }

      // Ignore pure modifier keys so they don't disrupt pending single-digit or barcode bursts
      if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') {
        return;
      }

      const char =
        digit !== null
          ? digit
          : e.key && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey
            ? e.key
            : null;

      if (char === null) {
        clearPendingDigitTimer();
        return;
      }

      lastKeyTimeRef.current = currentTime;

      const wasBufferEmpty = bufferRef.current.length === 0;

      // Collect normal characters (length === 1 ignores Shift, Control, etc.)
      // SECURITY FIX: Limit buffer size to prevent memory overflow (DoS) attacks
      if (bufferRef.current.length < 128) {
        bufferRef.current += char;
      }

      if (digit !== null && wasBufferEmpty && onSingleDigitRef.current && !isEditableTarget(e.target)) {
        // Wait briefly to confirm this is a standalone digit press rather than the start of a barcode scan
        clearPendingDigitTimer();
        pendingDigitTimerRef.current = window.setTimeout(() => {
          pendingDigitTimerRef.current = null;
          if (bufferRef.current === digit) {
            bufferRef.current = '';
            onSingleDigitRef.current?.(digit);
          }
        }, singleDigitDelay);
      } else {
        clearPendingDigitTimer();
      }
    };

    // Attach to `document` strictly using capture phase.
    // This allows keydown events to be globally intercepted without losing them 
    // to other inputs or body focus issues on Android WebViews.
    document.addEventListener('keydown', handleKeyDown, { capture: true });

    return () => {
      clearPendingDigitTimer();
      document.removeEventListener('keydown', handleKeyDown, { capture: true });
    };
  }, [timeout, singleDigitDelay]);
}
