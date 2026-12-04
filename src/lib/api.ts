let inMemoryBearerToken: string | null = null;

export function setSessionToken(token: string | null): void {
  inMemoryBearerToken = token;
}

export function getSessionToken(): string | null {
  return inMemoryBearerToken;
}

export class ApiError extends Error {
  public status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T = unknown>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'GRAB-Client',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (inMemoryBearerToken) {
    headers.Authorization = `Bearer ${inMemoryBearerToken}`;
  }

  const resp = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new ApiError(
      resp.status,
      (data as { error?: string }).error || `Request failed (${resp.status})`
    );
  }
  return data as T;
}

export function subscribeRealtime(onEvent: (eventType: string, payload: unknown) => void): () => void {
  const es = new EventSource('/api/realtime/stream');
  const eventTypes = [
    'connection.ready',
    'bot.status',
    'study.started',
    'study.updated',
    'study.completed',
    'ticket.opened',
    'ticket.updated',
    'voice.created',
    'voice.updated',
    'moderation.action',
    'security.alert',
    'config.updated',
    'audit.recorded',
    'squad.created',
    'squad.membership',
    'squad.logged',
    'custom_command.created',
    'custom_command.updated',
    'custom_command.deleted',
    'custom_command.triggered',
    'progression.adjusted',
    'achievement.updated',
    'giveaway.created',
    'giveaway.entry',
    'giveaway.ended',
    'invite.joined',
    'invite.left',
    'invite.code_created',
  ];

  const listeners: Array<[string, EventListener]> = [];
  for (const type of eventTypes) {
    const handler: EventListener = (evt) => {
      try {
        const parsed = JSON.parse((evt as MessageEvent).data);
        onEvent(type, parsed.payload);
      } catch {
        // Ignore malformed frame
      }
    };
    es.addEventListener(type, handler);
    listeners.push([type, handler]);
  }

  return () => {
    for (const [type, handler] of listeners) {
      es.removeEventListener(type, handler);
    }
    es.close();
  };
}
