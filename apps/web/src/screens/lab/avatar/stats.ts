/** Live numbers for the dev readout (mutated by the stage every frame, read by the readout twice a second). */
export type StageStats = {
  /** performance.now() (ms since navigation start) when the first frame with the model was drawn */
  firstFrameAt: number;
  /** CPU ms of that first frame (shader compile + texture upload) */
  firstFrameMs: number;
  /** EMA of CPU ms per drawn frame: apply (toArkit + morphs/bones) + three render */
  frameMs: number;
  applyMs: number;
  fps: number;
  triangles: number;
  morphs: number;
  parseMs: number;
  fetchMs: number;
  modelBytes: number;
};

export const emptyStats = (): StageStats => ({ firstFrameAt: 0, firstFrameMs: 0, frameMs: 0, applyMs: 0, fps: 0, triangles: 0, morphs: 0, parseMs: 0, fetchMs: 0, modelBytes: 0 });

export type StageStatus =
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'missing' }
  | { kind: 'offline' }
  | { kind: 'nowebgl' }
  | { kind: 'error'; message: string };
