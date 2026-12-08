/// <reference lib="webworker" />
import {
  env,
  InterruptableStoppingCriteria,
  pipeline,
  TextStreamer,
  type TextGenerationPipeline,
} from '@huggingface/transformers';

/* Browser-only conversational LLM running in a dedicated Web Worker.
   Uses onnx-community/Qwen2.5-0.5B-Instruct (Apache-2.0, 100% free, no API key):
   - WebGPU + shader-f16 → q4f16 (~483 MB, fastest)
   - WebGPU (no f16)     → q4 (~786 MB)
   - WASM CPU fallback   → q8 (~512 MB, works in any browser without WebGPU)
   Weights are cached by the browser's Cache API after the first download. */

export const CHAT_MODEL = 'onnx-community/Qwen2.5-0.5B-Instruct';
env.allowLocalModels = false;

export type ChatMessageParam = { role: 'system' | 'user' | 'assistant'; content: string };

type WorkerIn =
  | { type: 'init' }
  | { type: 'generate'; id: number; messages: ChatMessageParam[]; maxNewTokens?: number }
  | { type: 'abort'; id: number };

let generatorPromise: Promise<{ pipe: TextGenerationPipeline; device: 'webgpu' | 'wasm'; dtype: string }> | null = null;
const activeCriteria = new Map<number, InterruptableStoppingCriteria>();

function createProgressTracker() {
  const files = new Map<string, { loaded: number; total: number }>();
  let lastSent = -1;
  return (p: { status?: string; file?: string; loaded?: number; total?: number; progress?: number }) => {
    if (p.status === 'progress' && p.file) {
      const total = p.total ?? 0;
      const loaded = p.loaded ?? 0;
      if (total > 0) {
        files.set(p.file, { loaded, total });
        let sumLoaded = 0;
        let sumTotal = 0;
        for (const f of files.values()) {
          sumLoaded += f.loaded;
          sumTotal += f.total;
        }
        const pct = sumTotal > 0 ? Math.min(99, Math.round((sumLoaded / sumTotal) * 100)) : Math.round(p.progress ?? 0);
        if (pct !== lastSent) {
          lastSent = pct;
          self.postMessage({ type: 'load', progress: pct, file: p.file });
        }
      } else if (typeof p.progress === 'number') {
        const pct = Math.min(99, Math.round(p.progress));
        if (pct !== lastSent) {
          lastSent = pct;
          self.postMessage({ type: 'load', progress: pct, file: p.file });
        }
      }
    }
  };
}

async function detectWebGpuF16(): Promise<{ supported: boolean; f16: boolean }> {
  if (!('gpu' in navigator)) return { supported: false, f16: false };
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<{ features: Set<string> } | null> } }).gpu;
    const adapter = await gpu?.requestAdapter();
    if (!adapter) return { supported: false, f16: false };
    return { supported: true, f16: adapter.features.has('shader-f16') };
  } catch {
    return { supported: false, f16: false };
  }
}

async function loadModel(): Promise<{ pipe: TextGenerationPipeline; device: 'webgpu' | 'wasm'; dtype: string }> {
  const progress_callback = createProgressTracker();
  const gpu = await detectWebGpuF16();

  const attempts: Array<{ device: 'webgpu' | 'wasm'; dtype: 'q4f16' | 'q4' | 'q8' }> = [];
  if (gpu.supported) {
    if (gpu.f16) attempts.push({ device: 'webgpu', dtype: 'q4f16' });
    attempts.push({ device: 'webgpu', dtype: 'q4' });
  }
  attempts.push({ device: 'wasm', dtype: 'q8' });

  let lastErr: unknown;
  for (const cfg of attempts) {
    try {
      self.postMessage({ type: 'status', phase: 'loading', device: cfg.device, dtype: cfg.dtype });
      const pipe = (await pipeline('text-generation', CHAT_MODEL, {
        device: cfg.device,
        dtype: cfg.dtype,
        progress_callback,
      })) as TextGenerationPipeline;
      self.postMessage({ type: 'ready', device: cfg.device, dtype: cfg.dtype });
      return { pipe, device: cfg.device, dtype: cfg.dtype };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr ?? 'Failed to load browser AI model'));
}

async function ensureModel() {
  if (!generatorPromise) {
    generatorPromise = loadModel().catch((err) => {
      generatorPromise = null;
      throw err;
    });
  }
  return generatorPromise;
}

self.onmessage = async (e: MessageEvent<WorkerIn>) => {
  const msg = e.data;

  if (msg.type === 'abort') {
    activeCriteria.get(msg.id)?.interrupt();
    return;
  }

  if (msg.type === 'init') {
    try {
      await ensureModel();
    } catch (err) {
      self.postMessage({ type: 'init_error', message: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  if (msg.type === 'generate') {
    const { id, messages, maxNewTokens = 200 } = msg;
    const criteria = new InterruptableStoppingCriteria();
    activeCriteria.set(id, criteria);
    try {
      const { pipe } = await ensureModel();
      let accumulated = '';
      const streamer = new TextStreamer(pipe.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (chunk: string) => {
          accumulated += chunk;
          self.postMessage({ type: 'token', id, chunk, text: accumulated });
        },
      });

      const result = await pipe(messages, {
        max_new_tokens: maxNewTokens,
        do_sample: false,
        repetition_penalty: 1.25,
        no_repeat_ngram_size: 4,
        streamer,
        stopping_criteria: [criteria],
      });

      let finalText = accumulated;
      if (!finalText && Array.isArray(result) && result[0]) {
        const gen = (result[0] as { generated_text?: unknown }).generated_text;
        if (Array.isArray(gen)) {
          const last = gen[gen.length - 1] as { content?: string } | undefined;
          finalText = last?.content ?? '';
        } else if (typeof gen === 'string') {
          finalText = gen;
        }
      }

      self.postMessage({ type: 'done', id, text: finalText.trim(), aborted: criteria.interrupted });
    } catch (err) {
      self.postMessage({ type: 'error', id, message: err instanceof Error ? err.message : String(err) });
    } finally {
      activeCriteria.delete(id);
    }
  }
};
