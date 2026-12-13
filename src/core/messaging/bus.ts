import type { RuntimeMessage, RuntimeResponse } from './protocol.ts';

export async function sendRuntimeMessage<T = unknown>(
  message: RuntimeMessage,
): Promise<RuntimeResponse<T>> {
  try {
    const response = (await chrome.runtime.sendMessage(message)) as RuntimeResponse<T> | undefined;
    if (!response || typeof response !== 'object' || typeof response.ok !== 'boolean') {
      return {
        ok: false,
        error: {
          code: 'UNKNOWN',
          message: 'No response received from background service worker.',
        },
      };
    }
    return response;
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'UNKNOWN',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to communicate with background service worker.',
      },
    };
  }
}

export function onRuntimeMessage(
  handler: (
    message: RuntimeMessage,
    sender: chrome.runtime.MessageSender,
  ) => Promise<RuntimeResponse<unknown>>,
): () => void {
  const listener = (
    message: unknown,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: RuntimeResponse<unknown>) => void,
  ): boolean => {
    const extensionOrigin = chrome.runtime.getURL('');
    if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(extensionOrigin)) {
      return false;
    }

    if (!message || typeof message !== 'object' || !('type' in message)) {
      return false;
    }

    void (async () => {
      try {
        const res = await handler(message as RuntimeMessage, sender);
        sendResponse(res);
      } catch (error: unknown) {
        sendResponse({
          ok: false,
          error: {
            code: 'UNKNOWN',
            message: error instanceof Error ? error.message : 'Unhandled message error.',
          },
        });
      }
    })();
    return true;
  };

  chrome.runtime.onMessage.addListener(listener);
  return () => {
    chrome.runtime.onMessage.removeListener(listener);
  };
}
