import { createEngineWorkerExecutor } from './engineWorkerExecutor.ts';
import type { EngineWorkerRequest } from './engineWorkerProtocol.ts';

const executor = createEngineWorkerExecutor();

self.onmessage = (event: MessageEvent<EngineWorkerRequest>) => {
  const response = executor.handleRequest(event.data);
  self.postMessage(response);
};
