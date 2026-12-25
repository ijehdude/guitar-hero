import type { IncomingMessage, ServerResponse } from "node:http";
export function listAudio(dir: string): string[];
export function sendAudio(req: IncomingMessage, res: ServerResponse, dir: string, encoded: string): void;
