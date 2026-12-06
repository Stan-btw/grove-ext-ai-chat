import type { MessageActivityStep } from '../types';
import { messageId } from '../utils';

export interface StreamChunkEvent {
  id: string;
  text: string;
  done: boolean;
  error?: string;
  replace?: boolean;
}

export interface StreamToolEvent {
  id: string;
  name: string;
  args?: unknown;
  result?: string;
  done: boolean;
}

export interface StreamSnapshot {
  cleanText: string;
  resolvedText: string;
  steps: MessageActivityStep[];
  workedSeconds?: number;
  hasOpenThink: boolean;
}

/**
 * Tracks accumulated streaming prose, `<think>` blocks, and tool-use steps
 * for a single assistant turn without scattering mutable refs across React views.
 */
export function createStreamTracker() {
  let accumulated = '';
  let steps: MessageActivityStep[] = [];
  let activeThoughtId: string | null = null;
  let turnStartTime = Date.now();
  let passStartTime = Date.now();
  let hadExplicitThoughtInPass = false;

  const reset = () => {
    accumulated = '';
    steps = [];
    activeThoughtId = null;
    const now = Date.now();
    turnStartTime = now;
    passStartTime = now;
    hadExplicitThoughtInPass = false;
  };

  const applyChunk = (data: StreamChunkEvent): StreamSnapshot => {
    if (!data.done) {
      accumulated = data.replace ? data.text : accumulated + data.text;
    }

    const rawText = accumulated;
    let cleanText = rawText;
    const openIdx = rawText.indexOf('<think>');

    if (openIdx !== -1) {
      const closeIdx = rawText.indexOf('</think>');
      const thinkingText =
        closeIdx === -1 ? rawText.slice(openIdx + 7) : rawText.slice(openIdx + 7, closeIdx);
      const isOpen = closeIdx === -1 && !data.done;
      cleanText =
        closeIdx === -1
          ? rawText.slice(0, openIdx)
          : rawText.slice(0, openIdx) + rawText.slice(closeIdx + 8);

      if (thinkingText.trim()) {
        hadExplicitThoughtInPass = true;
        const now = Date.now();
        if (!activeThoughtId) {
          const newId = messageId('thought');
          activeThoughtId = newId;
          steps = [
            ...steps,
            {
              id: newId,
              kind: 'thought',
              thinking: thinkingText,
              done: !isOpen,
              startTime: now,
              endTime: !isOpen ? now : undefined,
              durationSeconds: !isOpen ? 1 : undefined,
            },
          ];
        } else {
          const currentId = activeThoughtId;
          steps = steps.map((s) => {
            if (s.id !== currentId || s.kind !== 'thought') return s;
            const endTime = !isOpen ? s.endTime ?? now : undefined;
            const durationSeconds = !isOpen
              ? s.durationSeconds ?? Math.max(1, Math.round(((endTime ?? now) - s.startTime) / 1000))
              : undefined;
            return { ...s, thinking: thinkingText, done: !isOpen, endTime, durationSeconds };
          });
          if (!isOpen) activeThoughtId = null;
        }
      }
    }

    if (data.done) {
      const now = Date.now();
      steps = steps.map((s) => {
        if (s.done) return s;
        if (s.kind === 'thought') {
          return {
            ...s,
            done: true,
            endTime: now,
            durationSeconds: Math.max(1, Math.round((now - s.startTime) / 1000)),
          };
        }
        return { ...s, done: true, endTime: now };
      });
      activeThoughtId = null;
    }

    const currentSteps = [...steps];
    let resolvedText = cleanText;
    if (data.done && !resolvedText.trim() && currentSteps.length > 0) {
      const lastTool = currentSteps
        .slice()
        .reverse()
        .find((s) => s.kind === 'tool' && s.result);
      if ((lastTool as any)?.result) resolvedText = (lastTool as any).result;
    }

    return {
      cleanText,
      resolvedText,
      steps: currentSteps,
      workedSeconds: data.done
        ? Math.max(1, Math.round((Date.now() - turnStartTime) / 1000))
        : undefined,
      hasOpenThink: openIdx !== -1,
    };
  };

  const applyToolUse = (data: StreamToolEvent): MessageActivityStep[] => {
    const now = Date.now();
    if (!data.done) {
      if (activeThoughtId) {
        const openId = activeThoughtId;
        steps = steps.map((s) =>
          s.id === openId && s.kind === 'thought'
            ? {
                ...s,
                done: true,
                endTime: now,
                durationSeconds: Math.max(1, Math.round((now - s.startTime) / 1000)),
              }
            : s
        );
        activeThoughtId = null;
      } else if (!hadExplicitThoughtInPass) {
        const preToolProse = accumulated.replace(/<think>[\s\S]*?(?:<\/think>|$)/g, '').trim();
        const argsText =
          data.args && typeof data.args === 'object' && Object.keys(data.args as object).length > 0
            ? ` avec ${JSON.stringify(data.args)}`
            : '';
        steps = [
          ...steps,
          {
            id: messageId('thought'),
            kind: 'thought',
            thinking: preToolProse || `Sélection et exécution de l'outil ${data.name}${argsText}.`,
            done: true,
            startTime: passStartTime,
            endTime: now,
            durationSeconds: Math.max(1, Math.round((now - passStartTime) / 1000)),
          },
        ];
      }
      hadExplicitThoughtInPass = true;
      steps = [
        ...steps,
        {
          id: messageId('tool'),
          kind: 'tool',
          name: data.name,
          args: data.args ?? {},
          done: false,
          startTime: now,
        },
      ];
    } else {
      const argsKey = data.args === undefined ? '' : JSON.stringify(data.args);
      const next = [...steps];
      for (let i = next.length - 1; i >= 0; i--) {
        const item = next[i];
        if (
          item.kind === 'tool' &&
          item.name === data.name &&
          (argsKey === '' || JSON.stringify(item.args ?? {}) === argsKey) &&
          !item.done
        ) {
          next[i] = { ...item, done: true, result: data.result, endTime: now };
          break;
        }
      }
      steps = next;
      passStartTime = now;
      hadExplicitThoughtInPass = false;
    }
    return [...steps];
  };

  const finalize = (fallbackContent: string) => {
    const rawGenerated = accumulated || fallbackContent;
    let generatedContent = rawGenerated.replace(/<think>[\s\S]*?(?:<\/think>|$)/g, '').trim();
    const finalSteps = steps.length > 0 ? [...steps] : undefined;
    if (!generatedContent && finalSteps?.length) {
      const lastToolStep = finalSteps
        .slice()
        .reverse()
        .find((s) => s.kind === 'tool' && s.result);
      if ((lastToolStep as any)?.result) generatedContent = (lastToolStep as any).result;
    }
    const workedSeconds = finalSteps?.length
      ? Math.max(1, Math.round((Date.now() - turnStartTime) / 1000))
      : undefined;
    return { generatedContent, finalSteps, workedSeconds };
  };

  return { reset, applyChunk, applyToolUse, finalize };
}
