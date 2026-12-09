import type { TabReviewOutcome } from '@/features/chat/state/types';
import { t } from '@/i18n/i18n';

export interface TurnCompletionNotificationOptions {
  readonly outcome: TabReviewOutcome;
  readonly conversationTitle?: string | null;
  readonly enabled: boolean;
}

/**
 * Shows a desktop system notification when a turn settles while Obsidian is not focused.
 * No-ops when disabled, when the window is focused, or when Web Notifications are unavailable.
 */
export function notifyTurnCompleted(options: TurnCompletionNotificationOptions): void {
  if (!options.enabled) return;
  if (typeof activeDocument === 'undefined' || activeDocument.hasFocus()) return;
  if (typeof Notification === 'undefined') return;

  const title = t('chat.notification.title');
  const trimmedTitle = options.conversationTitle?.trim();
  const body = options.outcome === 'error'
    ? (trimmedTitle ? t('chat.notification.errorWithTitle', { title: trimmedTitle }) : t('chat.notification.error'))
    : (trimmedTitle ? t('chat.notification.completedWithTitle', { title: trimmedTitle }) : t('chat.notification.completed'));

  const show = (): void => {
    try {
      const notification = new Notification(title, { body });
      notification.onclick = () => {
        if (typeof window !== 'undefined' && typeof window.focus === 'function') {
          window.focus();
        }
        notification.close();
      };
    } catch {
      // Ignore platform notification errors so turn settlement is never disrupted.
    }
  };

  if (Notification.permission === 'granted') {
    show();
  } else if (Notification.permission === 'default' && typeof Notification.requestPermission === 'function') {
    void Notification.requestPermission()
      .then(permission => {
        if (permission === 'granted') show();
      })
      .catch(() => {
        // Ignore permission request failures.
      });
  }
}
