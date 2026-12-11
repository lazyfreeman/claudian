import type { TabReviewOutcome } from '@/features/chat/state/types';
import { t } from '@/i18n/i18n';
import { showDesktopNotification } from '@/utils/desktopNotifications';

export interface TurnCompletionNotificationOptions {
  readonly outcome: TabReviewOutcome;
  readonly conversationTitle?: string | null;
  readonly vaultName?: string | null;
  readonly enabled: boolean;
}

/**
 * Shows a desktop system notification when a turn settles while Obsidian is not focused.
 * No-ops when disabled or while the active Obsidian window has focus.
 */
export function notifyTurnCompleted(options: TurnCompletionNotificationOptions): void {
  if (!options.enabled) return;
  if (typeof activeDocument === 'undefined' || activeDocument.hasFocus()) return;

  const title = t('chat.notification.title');
  const trimmedTitle = options.conversationTitle?.trim();
  const body = options.outcome === 'error'
    ? (trimmedTitle ? t('chat.notification.errorWithTitle', { title: trimmedTitle }) : t('chat.notification.error'))
    : (trimmedTitle ? t('chat.notification.completedWithTitle', { title: trimmedTitle }) : t('chat.notification.completed'));

  showDesktopNotification({
    title,
    body,
    vaultName: options.vaultName,
  });
}
