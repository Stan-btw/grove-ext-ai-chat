import type { MessageAttachment } from './types';

export const MESSAGE_ATTACHMENT_LIMITS = {
  count: 8,
  fileBytes: 10 * 1024 * 1024,
  totalBytes: 20 * 1024 * 1024,
} as const;

/** Selects files that fit the per-file, total-size and total-count limits. */
export function selectMessageAttachmentFiles(
  files: File[],
  existing: MessageAttachment[]
): { accepted: File[]; rejected: number } {
  let totalBytes = existing.reduce((sum, item) => sum + (item.size ?? 0), 0);
  const accepted: File[] = [];
  let rejected = 0;

  for (const file of files) {
    if (
      existing.length + accepted.length >= MESSAGE_ATTACHMENT_LIMITS.count ||
      file.size > MESSAGE_ATTACHMENT_LIMITS.fileBytes ||
      totalBytes + file.size > MESSAGE_ATTACHMENT_LIMITS.totalBytes
    ) {
      rejected += 1;
      continue;
    }
    accepted.push(file);
    totalBytes += file.size;
  }

  return { accepted, rejected };
}

/** Generates a locally-unique id for a message or an attachment. */
export function messageId(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/** Keeps the first word of the profile name for the greeting. */
export function firstName(userName: string | null | undefined): string {
  const cleaned = (userName ?? '').trim();
  if (!cleaned) return 'Stanley';
  return cleaned.split(/\s+/)[0];
}

/** Data URL for a file, without any transformation. */
export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the image'));
    reader.readAsDataURL(file);
  });
}

/**
 * Downscales an image before attaching it. Vision models tokenize images by
 * resolution, so shipping a 6 MB phone photo straight into the prompt makes a
 * single turn take minutes. 1280 px on the longest edge is plenty of detail.
 */
export async function downscaleImage(file: File, maxEdge = 1280): Promise<string> {
  const dataUrl = await readFileAsDataUrl(file);
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode the image'));
    el.src = dataUrl;
  }).catch(() => null);

  // A format the canvas cannot decode (svg, heic…) is still worth sending raw.
  if (!image) return dataUrl;
  if (image.width <= maxEdge && image.height <= maxEdge) return dataUrl;

  const ratio = Math.min(maxEdge / image.width, maxEdge / image.height);
  const width = Math.round(image.width * ratio);
  const height = Math.round(image.height * ratio);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return dataUrl;
  context.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** Reads a text document and caps what we send to the model. */
export async function readDocument(file: File, maxChars = 120_000): Promise<string> {
  const text = await file.text();
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n\n[document truncated — ${text.length - maxChars} characters omitted]`;
}

/** Renders a compact size label for attachments. */
export function formatBytes(bytes: number | undefined): string {
  if (!bytes || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Estimates token usage for a conversation (characters / 3.8 + message overhead). */
export function estimateMessageTokens(
  messages: Array<{ content?: string; documents?: Array<{ name: string; value: string }> }>,
  systemPrompt?: string
): number {
  let chars = (systemPrompt || '').length;
  for (const m of messages) {
    chars += (m.content || '').length;
    if (m.documents) {
      for (const d of m.documents) {
        chars += (d.value || '').length + (d.name || '').length;
      }
    }
  }
  return Math.ceil(chars / 3.8) + messages.length * 4;
}

/** Determines whether an agent uses native multimodal omni audio. */
export function isOmniAgent(agent: { id?: string; model?: string; backend?: string; audioMode?: string } | null | undefined): boolean {
  if (!agent) return false;
  const id = (agent.id ?? '').toLowerCase();
  const model = (agent.model ?? '').toLowerCase();
  const backend = (agent.backend ?? '').toLowerCase();
  const audioMode = (agent.audioMode ?? '').toLowerCase();
  return (
    audioMode === 'omni' ||
    backend === 'omni' ||
    id.includes('omni') ||
    model.includes('omni') ||
    model.includes('lfm3-audio')
  );
}
