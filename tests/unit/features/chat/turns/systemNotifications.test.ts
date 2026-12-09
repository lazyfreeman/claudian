import { execFile } from 'child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { notifyTurnCompleted } from '@/features/chat/turns/systemNotifications';

vi.mock('child_process', () => ({
  execFile: vi.fn(),
}));

interface MockNotificationInstance {
  title: string;
  options?: NotificationOptions;
  onclick: ((this: Notification, ev: Event) => unknown) | null;
  close: ReturnType<typeof vi.fn>;
}

describe('notifyTurnCompleted', () => {
  const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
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
    vi.mocked(execFile).mockReset();
    setPlatform('darwin');
    installMockNotification();
    hasFocus = vi.fn(() => false);
    windowFocus = vi.fn();
    vi.stubGlobal('activeDocument', { hasFocus });
    vi.stubGlobal('window', { focus: windowFocus });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalPlatform) {
      Object.defineProperty(process, 'platform', originalPlatform);
    }
  });

  it('shows a web notification on non-Windows when Obsidian is not focused', () => {
    notifyTurnCompleted({
      outcome: 'completed',
      conversationTitle: 'Refactor auth',
      enabled: true,
    });

    expect(instances).toHaveLength(1);
    expect(instances[0].title).toBe('Claudian');
    expect(instances[0].options?.body).toContain('Refactor auth');
    expect(execFile).not.toHaveBeenCalled();
  });

  it('shows a native Windows Toast via PowerShell on win32 when Obsidian is not focused', () => {
    setPlatform('win32');

    notifyTurnCompleted({
      outcome: 'completed',
      conversationTitle: 'Refactor auth',
      enabled: true,
    });

    expect(instances).toHaveLength(0);
    expect(execFile).toHaveBeenCalledTimes(1);
    const [file, args, options] = vi.mocked(execFile).mock.calls[0];
    expect(file).toBe('powershell.exe');
    expect(args).toEqual(expect.arrayContaining(['-NoProfile', '-NonInteractive', '-Command']));
    expect(options).toMatchObject({
      windowsHide: true,
      env: expect.objectContaining({
        CLAUDIAN_NOTIFY_TITLE: 'Claudian',
        CLAUDIAN_NOTIFY_BODY: expect.stringContaining('Refactor auth'),
      }),
    });
  });

  it('does not show a notification when Obsidian is focused', () => {
    hasFocus.mockReturnValue(true);

    notifyTurnCompleted({
      outcome: 'completed',
      conversationTitle: 'Refactor auth',
      enabled: true,
    });

    expect(instances).toHaveLength(0);
    expect(execFile).not.toHaveBeenCalled();
  });

  it('does not show a notification when disabled in settings', () => {
    setPlatform('win32');

    notifyTurnCompleted({
      outcome: 'completed',
      conversationTitle: 'Refactor auth',
      enabled: false,
    });

    expect(instances).toHaveLength(0);
    expect(execFile).not.toHaveBeenCalled();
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
