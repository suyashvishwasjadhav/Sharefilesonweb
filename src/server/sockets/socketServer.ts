import { Server as SocketIOServer } from 'socket.io';
import type { Server as HttpServer } from 'http';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
} from '../../shared/socketTypes.js';
import { registerSocketEvents } from './socketEvents.js';

let globalIO: SocketIOServer<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData> | null = null;

export function getSocketServer(): SocketIOServer<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
> | null {
  return globalIO;
}

export function createSocketServer(
  httpServer: HttpServer,
): SocketIOServer<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData> {
  const io = new SocketIOServer<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>(
    httpServer,
    {
      cors: {
        origin: '*', // Allow connections from LAN IP in offline browser mode
        methods: ['GET', 'POST'],
      },
      pingTimeout: 120000, // 120s to prevent mobile sleep/lock from immediately dropping connection
      pingInterval: 25000,
    },
  );

  globalIO = io;
  registerSocketEvents(io);

  return io;
}
