import { execFile } from 'child_process';

import type { TabReviewOutcome } from '@/features/chat/state/types';
import { t } from '@/i18n/i18n';

export interface TurnCompletionNotificationOptions {
  readonly outcome: TabReviewOutcome;
  readonly conversationTitle?: string | null;
  readonly vaultName?: string | null;
  readonly enabled: boolean;
}

const WINDOWS_POWERSHELL_APP_ID = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildWindowsToastScript(title: string, body: string, vaultName?: string | null): string {
  const launchUri = vaultName?.trim()
    ? `obsidian://open?vault=${encodeURIComponent(vaultName.trim())}`
    : 'obsidian://open';
  const xml = `<toast activationType="protocol" launch="${escapeXml(launchUri)}"><visual><binding template="ToastText02"><text id="1">${escapeXml(title)}</text><text id="2">${escapeXml(body)}</text></binding></visual></toast>`;
  const escapedXml = xml.replace(/'/g, "''");
  return [
    '[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null',
    '[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null',
    '$xml = New-Object Windows.Data.Xml.Dom.XmlDocument',
    `$xml.LoadXml('${escapedXml}')`,
    '$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)',
    `[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('${WINDOWS_POWERSHELL_APP_ID}').Show($toast)`,
  ].join('; ');
}

function showWindowsToastNotification(title: string, body: string, vaultName?: string | null): void {
  try {
    const script = buildWindowsToastScript(title, body, vaultName);
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { windowsHide: true },
      () => {
        // Ignore PowerShell toast errors so turn settlement is never disrupted.
      },
    );
  } catch {
    // Ignore spawn errors on restricted environments.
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
 * Uses native WinRT Toast notifications on Windows (where Electron's Web Notification is often
 * silently dropped without a registered AppUserModelID) and Web Notifications elsewhere.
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
    showWindowsToastNotification(title, body, options.vaultName);
    return;
  }

  showWebNotification(title, body);
}
