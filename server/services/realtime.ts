import type { Response } from 'express';

export interface RealtimeEvent {
  type: string;
  payload: unknown;
  timestamp: string;
}

class RealtimeHub {
  private clients = new Set<Response>();

  public addClient(res: Response): void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    this.clients.add(res);
    this.sendToClient(res, {
      type: 'connection.ready',
      payload: { connectedClients: this.clients.size },
      timestamp: new Date().toISOString(),
    });

    const keepAlive = setInterval(() => {
      if (res.writableEnded) {
        clearInterval(keepAlive);
        this.clients.delete(res);
        return;
      }
      res.write(`: heartbeat ${Date.now()}\n\n`);
    }, 25_000);

    res.on('close', () => {
      clearInterval(keepAlive);
      this.clients.delete(res);
    });
  }

  public broadcast(type: string, payload: unknown): void {
    const event: RealtimeEvent = {
      type,
      payload,
      timestamp: new Date().toISOString(),
    };
    for (const res of this.clients) {
      if (res.writableEnded) {
        this.clients.delete(res);
        continue;
      }
      this.sendToClient(res, event);
    }
  }

  public getClientCount(): number {
    return this.clients.size;
  }

  private sendToClient(res: Response, event: RealtimeEvent): void {
    res.write(`event: ${event.type}\n`);
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  }
}

export const realtimeHub = new RealtimeHub();
