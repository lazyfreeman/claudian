import { execFile } from 'child_process';

export interface DesktopNotificationPayload {
  readonly title: string;
  readonly body: string;
  readonly vaultName?: string | null;
}

const WINDOWS_POWERSHELL_APP_ID = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe';

/**
 * Static WinRT Toast script. Values are passed via environment variables and assigned through
 * XmlDocument DOM APIs so no untrusted text is interpolated into PowerShell or XML, and no
 * base64 `-EncodedCommand` is needed.
 */
const WINDOWS_TOAST_SCRIPT = [
  '[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null',
  '[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null',
  '$xml = New-Object Windows.Data.Xml.Dom.XmlDocument',
  '$xml.LoadXml(\'<toast activationType="protocol"><visual><binding template="ToastText02"><text id="1"></text><text id="2"></text></binding></visual></toast>\')',
  '$xml.DocumentElement.SetAttribute(\'launch\', $env:CLAUDIAN_TOAST_LAUNCH)',
  '$texts = $xml.GetElementsByTagName(\'text\')',
  '$texts.Item(0).InnerText = $env:CLAUDIAN_TOAST_TITLE',
  '$texts.Item(1).InnerText = $env:CLAUDIAN_TOAST_BODY',
  '$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)',
  `[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('${WINDOWS_POWERSHELL_APP_ID}').Show($toast)`,
].join('; ');

function isWindows(): boolean {
  return typeof process !== 'undefined' && process.platform === 'win32';
}

function buildObsidianLaunchUri(vaultName?: string | null): string {
  const trimmed = vaultName?.trim();
  return trimmed ? `obsidian://open?vault=${encodeURIComponent(trimmed)}` : 'obsidian://open';
}

function showWindowsToastNotification(payload: DesktopNotificationPayload): void {
  try {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_TOAST_SCRIPT],
      {
        windowsHide: true,
        env: {
          ...process.env,
          CLAUDIAN_TOAST_TITLE: payload.title,
          CLAUDIAN_TOAST_BODY: payload.body,
          CLAUDIAN_TOAST_LAUNCH: buildObsidianLaunchUri(payload.vaultName),
        },
      },
      () => {
        // Ignore PowerShell toast errors so turn settlement is never disrupted.
      },
    );
  } catch {
    // Ignore spawn errors on restricted environments.
  }
}

function showWebNotification(payload: DesktopNotificationPayload): void {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

  try {
    const notification = new Notification(payload.title, { body: payload.body });
    notification.onclick = () => {
      if (typeof window !== 'undefined' && typeof window.focus === 'function') {
        window.focus();
      }
      notification.close();
    };
  } catch {
    // Ignore platform notification errors so turn settlement is never disrupted.
  }
}

/**
 * Requests browser/OS notification permission on platforms that use the Web Notification API.
 * Call only in response to an explicit user opt-in (e.g. enabling the setting), never during
 * startup or background turn completion.
 */
export function requestDesktopNotificationPermission(): void {
  if (isWindows()) return;
  if (typeof Notification === 'undefined' || Notification.permission !== 'default') return;
  if (typeof Notification.requestPermission !== 'function') return;

  try {
    void Promise.resolve(Notification.requestPermission()).catch(() => {
      // Ignore permission request failures.
    });
  } catch {
    // Ignore synchronous permission request failures.
  }
}

/**
 * Displays a desktop notification using native WinRT Toast on Windows (where Electron's Web
 * Notification is silently dropped without a registered Start Menu AppUserModelID) and the
 * Web Notification API on other platforms.
 */
export function showDesktopNotification(payload: DesktopNotificationPayload): void {
  if (isWindows()) {
    showWindowsToastNotification(payload);
    return;
  }

  showWebNotification(payload);
}
