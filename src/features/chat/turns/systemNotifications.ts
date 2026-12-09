import { execFile } from 'child_process';

import type { TabReviewOutcome } from '@/features/chat/state/types';
import { t } from '@/i18n/i18n';

export interface TurnCompletionNotificationOptions {
  readonly outcome: TabReviewOutcome;
  readonly conversationTitle?: string | null;
  readonly enabled: boolean;
}

const WINDOWS_POWERSHELL_AUMID = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe';

const WINDOWS_TOAST_SCRIPT = [
  '[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null',
  '[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null',
  '$title = [System.Security.SecurityElement]::Escape($env:CLAUDIAN_NOTIFY_TITLE)',
  '$body = [System.Security.SecurityElement]::Escape($env:CLAUDIAN_NOTIFY_BODY)',
  '$xml = New-Object Windows.Data.Xml.Dom.XmlDocument',
  '$xml.LoadXml("<toast><visual><binding template=\'ToastText02\'><text id=\'1\'>$title</text><text id=\'2\'>$body</text></binding></visual></toast>")',
  '$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)',
  `[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('${WINDOWS_POWERSHELL_AUMID}').Show($toast)`,
].join('; ');

function showWindowsToast(title: string, body: string): void {
  try {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_TOAST_SCRIPT],
      {
        windowsHide: true,
        env: {
          ...process.env,
          CLAUDIAN_NOTIFY_TITLE: title,
          CLAUDIAN_NOTIFY_BODY: body,
        },
      },
      () => {
        // Ignore platform notification errors so turn settlement is never disrupted.
      },
    );
  } catch {
    // Ignore platform notification errors so turn settlement is never disrupted.
  }
}

function showWebNotification(title: string, body: string): void {
  if (typeof Notification === 'undefined') return;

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

/**
 * Shows a desktop system notification when a turn settles while Obsidian is not focused.
 * On Windows, uses native WinRT Toast notifications via PowerShell because Obsidian's
 * Electron renderer may not have a registered Windows AppUserModelID for Web Notifications.
 */
export function notifyTurnCompleted(options: TurnCompletionNotificationOptions): void {
  if (!options.enabled) return;
  if (typeof activeDocument === 'undefined' || activeDocument.hasFocus()) return;

  const title = t('chat.notification.title');
  const trimmedTitle = options.conversationTitle?.trim();
  const body = options.outcome === 'error'
    ? (trimmedTitle ? t('chat.notification.errorWithTitle', { title: trimmedTitle }) : t('chat.notification.error'))
    : (trimmedTitle ? t('chat.notification.completedWithTitle', { title: trimmedTitle }) : t('chat.notification.completed'));

  if (typeof process !== 'undefined' && process.platform === 'win32') {
    showWindowsToast(title, body);
    return;
  }

  showWebNotification(title, body);
}
