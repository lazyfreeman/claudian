import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { notifyTurnCompleted } from '@/features/chat/turns/systemNotifications';

interface MockNotificationInstance {
  title: string;
  options?: NotificationOptions;
  onclick: ((this: Notification, ev: Event) => unknown) | null;
  close: ReturnType<typeof vi.fn>;
}

describe('notifyTurnCompleted', () => {
  let instances: MockNotificationInstance[];
  let permission: NotificationPermission;
  let requestPermission: ReturnType<typeof vi.fn<() => Promise<NotificationPermission>>>;
  let hasFocus: ReturnType<typeof vi.fn<() => boolean>>;
  let windowFocus: ReturnType<typeof vi.fn<() => void>>;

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
    installMockNotification();
    hasFocus = vi.fn(() => false);
    windowFocus = vi.fn();
    vi.stubGlobal('activeDocument', { hasFocus });
    vi.stubGlobal('window', { focus: windowFocus });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows a system notification when Obsidian is not focused', () => {
    notifyTurnCompleted({
      outcome: 'completed',
      conversationTitle: 'Refactor auth',
      enabled: true,
    });

    expect(instances).toHaveLength(1);
    expect(instances[0].title).toBe('Claudian');
    expect(instances[0].options?.body).toContain('Refactor auth');
  });

  it('does not show a notification when Obsidian is focused', () => {
    hasFocus.mockReturnValue(true);

    notifyTurnCompleted({
      outcome: 'completed',
      conversationTitle: 'Refactor auth',
      enabled: true,
    });

    expect(instances).toHaveLength(0);
  });

  it('does not show a notification when disabled in settings', () => {
    notifyTurnCompleted({
      outcome: 'completed',
      conversationTitle: 'Refactor auth',
      enabled: false,
    });

    expect(instances).toHaveLength(0);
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
