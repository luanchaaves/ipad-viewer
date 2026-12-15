import crypto from 'node:crypto';

/**
 * NEXUS — OBS Studio WebSocket v5 Integration Client
 * Directly connects to OBS WebSocket server via native WebSocket.
 * Implements OBS WebSocket Protocol v5.x with authentication, request/response tracking,
 * live telemetry polling, and robust timeout handling.
 */
export class ObsWebSocketClient {
  constructor({ url = process.env.OBS_WEBSOCKET_URL, password = process.env.OBS_WEBSOCKET_PASSWORD, timeoutMs = 3000 } = {}) {
    this.url = url;
    this.password = password;
    this.timeoutMs = timeoutMs;
  }

  /**
   * Execute an authentic OBS v5 WebSocket request with timeout and response validation
   */
  async sendRequest(requestType, requestData = {}) {
    if (!this.url) {
      throw new Error('OBS WebSocket URL is not configured');
    }

    return new Promise((resolve, reject) => {
      let isResolved = false;
      const requestId = crypto.randomUUID();
      let ws;

      const timer = setTimeout(() => {
        if (!isResolved) {
          isResolved = true;
          try { ws?.close(); } catch {}
          reject(new Error(`OBS WebSocket request '${requestType}' timed out after ${this.timeoutMs}ms`));
        }
      }, this.timeoutMs);

      try {
        ws = new globalThis.WebSocket(this.url);
      } catch (err) {
        clearTimeout(timer);
        return reject(new Error(`Failed to initialize OBS WebSocket: ${err.message}`));
      }

      ws.onopen = () => {};

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          // Op 0: Hello from OBS WebSocket v5
          if (msg.op === 0) {
            const identifyPayload = {
              op: 1,
              d: { rpcVersion: 1 }
            };
            if (msg.d?.authentication && this.password) {
              const auth = msg.d.authentication;
              const secret = crypto.createHash('sha256').update(this.password + auth.salt).digest('base64');
              const authResponse = crypto.createHash('sha256').update(secret + auth.challenge).digest('base64');
              identifyPayload.d.authentication = authResponse;
            }
            ws.send(JSON.stringify(identifyPayload));
          } else if (msg.op === 2) {
            // Op 2: Identified -> send Op 6 Request
            const reqPayload = {
              op: 6,
              d: {
                requestType,
                requestId,
                requestData
              }
            };
            ws.send(JSON.stringify(reqPayload));
          } else if (msg.op === 7) {
            // Op 7: RequestResponse
            if (msg.d?.requestId === requestId) {
              clearTimeout(timer);
              if (!isResolved) {
                isResolved = true;
                try { ws.close(); } catch {}
                if (msg.d.requestStatus?.result) {
                  resolve({
                    success: true,
                    requestType,
                    responseData: msg.d.responseData || {},
                    comment: msg.d.requestStatus?.comment
                  });
                } else {
                  reject(new Error(msg.d.requestStatus?.comment || `OBS request '${requestType}' failed with code ${msg.d.requestStatus?.code}`));
                }
              }
            }
          }
        } catch (err) {
          clearTimeout(timer);
          if (!isResolved) {
            isResolved = true;
            try { ws?.close(); } catch {}
            reject(err);
          }
        }
      };

      ws.onerror = (err) => {
        clearTimeout(timer);
        if (!isResolved) {
          isResolved = true;
          try { ws?.close(); } catch {}
          reject(new Error(`OBS WebSocket connection error: ${err.message || 'Host unreachable'}`));
        }
      };

      ws.onclose = (event) => {
        if (!isResolved) {
          clearTimeout(timer);
          isResolved = true;
          reject(new Error(`OBS WebSocket closed prematurely (code ${event.code}: ${event.reason || 'abnormal closure'})`));
        }
      };
    });
  }

  /**
   * Query Live OBS State
   */
  async getStatus() {
    if (!this.url) {
      return {
        configured: false,
        status: 'UNCONFIGURED',
        isStreaming: false,
        isRecording: false,
        activeScene: null,
        availableScenes: []
      };
    }
    try {
      const sceneRes = await this.sendRequest('GetCurrentProgramScene');
      let recRes = { responseData: { outputActive: false } };
      let streamRes = { responseData: { outputActive: false } };
      let scenesRes = { responseData: { scenes: [] } };
      try { recRes = await this.sendRequest('GetRecordStatus'); } catch {}
      try { streamRes = await this.sendRequest('GetStreamStatus'); } catch {}
      try { scenesRes = await this.sendRequest('GetSceneList'); } catch {}

      const availableScenes = (scenesRes.responseData?.scenes || []).map(s => s.sceneName || s.name || s);
      const activeScene = sceneRes.responseData?.currentProgramSceneName || null;
      if (activeScene && !availableScenes.includes(activeScene)) {
        availableScenes.unshift(activeScene);
      }

      return {
        configured: true,
        status: 'CONNECTED',
        isStreaming: Boolean(streamRes.responseData?.outputActive),
        isRecording: Boolean(recRes.responseData?.outputActive),
        activeScene,
        availableScenes
      };
    } catch (err) {
      return {
        configured: true,
        status: 'DISCONNECTED',
        isStreaming: false,
        isRecording: false,
        activeScene: null,
        availableScenes: [],
        error: err.message
      };
    }
  }
}
