import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { execFileMock } = vi.hoisted(() => ({
  execFileMock: vi.fn(),
}));

vi.mock('child_process', () => ({
  execFile: execFileMock,
}));

import { notifyTurnCompleted } from '@/features/chat/turns/systemNotifications';

interface MockNotificationInstance {
  title: string;
  options?: NotificationOptions;
  onclick: ((this: Notification, ev: Event) => unknown) | null;
  close: ReturnType<typeof vi.fn>;
}

describe('notifyTurnCompleted', () => {
  const originalPlatformDescriptor = Object.getOwnPropertyDescriptor(process, 'platform');
  let instances: MockNotificationInstance[];
  let permission: NotificationPermission;
  let requestPermission: ReturnType<typeof vi.fn<() => Promise<NotificationPermission>>>;
  let hasFocus: ReturnType<typeof vi.fn<() => boolean>>;
  let windowFocus: ReturnType<typeof vi.fn<() => void>>;

  function setPlatform(platform: NodeJS.Platform): void {
    Object.defineProperty(process, 'platform', { value: platform, configurable: true });
  }

  function installMockNotification(): void {
    instances = [];
    permission = 'granted';
    requestPermission = vi.fn(async () => permission);

    class MockNotification {
      static get permission(): NotificationPermission {
        return permission;
      }

      static requestPermission(): Promise<NotificationPermission> {
        return requestPermission();
      }

      onclick: ((this: Notification, ev: Event) => unknown) | null = null;
      close = vi.fn();

      constructor(public title: string, public options?: NotificationOptions) {
        instances.push(this);
      }
    }

    vi.stubGlobal('Notification', MockNotification);
  }

  beforeEach(() => {
    execFileMock.mockReset();
    setPlatform('darwin');
    installMockNotification();
    hasFocus = vi.fn(() => false);
    windowFocus = vi.fn();
    vi.stubGlobal('activeDocument', { hasFocus });
    vi.stubGlobal('window', { focus: windowFocus });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalPlatformDescriptor) {
      Object.defineProperty(process, 'platform', originalPlatformDescriptor);
    }
  });

  it('shows a web notification on non-Windows platforms when Obsidian is not focused', () => {
    notifyTurnCompleted({
      outcome: 'completed',
      conversationTitle: 'Refactor auth',
      enabled: true,
    });

    expect(instances).toHaveLength(1);
    expect(instances[0].title).toBe('Claudian');
    expect(instances[0].options?.body).toContain('Refactor auth');
    expect(execFileMock).not.toHaveBeenCalled();
  });

  it('shows a native Windows Toast via PowerShell on win32 when unfocused', () => {
    setPlatform('win32');

    notifyTurnCompleted({
      outcome: 'completed',
      conversationTitle: 'Fix <A & B>',
      vaultName: 'My Vault',
      enabled: true,
    });

    expect(instances).toHaveLength(0);
    expect(execFileMock).toHaveBeenCalledTimes(1);
    const [command, args, opts] = execFileMock.mock.calls[0];
    expect(command).toBe('powershell.exe');
    expect(args.slice(0, 3)).toEqual(['-NoProfile', '-NonInteractive', '-EncodedCommand']);
    expect(opts).toEqual({ windowsHide: true });

    const decoded = Buffer.from(args[3], 'base64').toString('utf16le');
    expect(decoded).toContain('activationType="protocol"');
    expect(decoded).toContain('launch="obsidian://open?vault=My%20Vault"');
    expect(decoded).toContain('Claudian');
    expect(decoded).toContain('Fix &lt;A &amp; B&gt;');
  });

  it('does not show a notification when Obsidian is focused', () => {
    hasFocus.mockReturnValue(true);

    notifyTurnCompleted({
      outcome: 'completed',
      conversationTitle: 'Refactor auth',
      enabled: true,
    });

    expect(instances).toHaveLength(0);
    expect(execFileMock).not.toHaveBeenCalled();
  });

  it('does not show a notification when disabled in settings', () => {
    notifyTurnCompleted({
      outcome: 'completed',
      conversationTitle: 'Refactor auth',
      enabled: false,
    });

    expect(instances).toHaveLength(0);
    expect(execFileMock).not.toHaveBeenCalled();
  });

  it('uses error copy and handles missing conversation titles', () => {
    notifyTurnCompleted({
      outcome: 'error',
      conversationTitle: null,
      enabled: true,
    });

    expect(instances).toHaveLength(1);
    expect(instances[0].options?.body).toBeTruthy();
    expect(instances[0].options?.body).not.toContain('undefined');
  });

  it('focuses the window and closes the notification when clicked', () => {
    notifyTurnCompleted({
      outcome: 'completed',
      conversationTitle: 'Refactor auth',
      enabled: true,
    });

    const instance = instances[0];
    instance.onclick?.call(instance as unknown as Notification, new Event('click'));

    expect(windowFocus).toHaveBeenCalledTimes(1);
    expect(instance.close).toHaveBeenCalledTimes(1);
  });

  it('does not notify when permission is denied', () => {
    permission = 'denied';

    notifyTurnCompleted({
      outcome: 'completed',
      conversationTitle: 'Refactor auth',
      enabled: true,
    });

    expect(instances).toHaveLength(0);
  });
});
