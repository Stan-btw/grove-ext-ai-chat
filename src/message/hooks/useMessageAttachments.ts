import { useCallback, useState } from 'react';
import type { MessageAttachment } from '../types';
import {
  downscaleImage,
  formatBytes,
  MESSAGE_ATTACHMENT_LIMITS,
  messageId,
  readDocument,
  selectMessageAttachmentFiles,
} from '../utils';

export function useMessageAttachments(onError: (message: string) => void) {
  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);

  const addAttachments = useCallback(
    async (files: FileList, kind: MessageAttachment['kind']) => {
      const { accepted, rejected } = selectMessageAttachmentFiles(Array.from(files), attachments);
      if (rejected > 0) {
        onError(
          `Skipped ${rejected} file${rejected === 1 ? '' : 's'}. Limit: ${MESSAGE_ATTACHMENT_LIMITS.count} files, ${formatBytes(MESSAGE_ATTACHMENT_LIMITS.fileBytes)} each, ${formatBytes(MESSAGE_ATTACHMENT_LIMITS.totalBytes)} total.`
        );
      }
      if (accepted.length === 0) return;

      const staged = await Promise.all(
        accepted.map(async (file): Promise<MessageAttachment | null> => {
          try {
            const value = kind === 'image' ? await downscaleImage(file) : await readDocument(file);
            return {
              id: messageId('attachment'),
              kind,
              name: file.name,
              value,
              size: file.size,
            };
          } catch {
            onError(`Could not read “${file.name}”.`);
            return null;
          }
        })
      );
      setAttachments((previous) => [
        ...previous,
        ...staged.filter((item): item is MessageAttachment => item !== null),
      ]);
    },
    [attachments, onError]
  );

  const addLocalFileAttachment = useCallback(
    async (filePath: string): Promise<{ attached: boolean; kind?: MessageAttachment['kind']; name: string }> => {
      const normalized = filePath.trim();
      const name = normalized.split(/[\\/]/).filter(Boolean).pop() ?? normalized;
      if (!normalized || !window.grove?.files?.preview) {
        return { attached: false, name };
      }
      try {
        const preview = await window.grove.files.preview(normalized);
        if (preview.kind === 'image' && preview.dataUrl) {
          const item: MessageAttachment = {
            id: messageId('attachment'),
            kind: 'image',
            name,
            value: preview.dataUrl,
          };
          setAttachments((prev) => [...prev.slice(-(MESSAGE_ATTACHMENT_LIMITS.count - 1)), item]);
          return { attached: true, kind: 'image', name };
        }
        if (preview.kind === 'text' && preview.text !== null && preview.text !== undefined) {
          const item: MessageAttachment = {
            id: messageId('attachment'),
            kind: 'document',
            name,
            value: preview.text,
          };
          setAttachments((prev) => [...prev.slice(-(MESSAGE_ATTACHMENT_LIMITS.count - 1)), item]);
          return { attached: true, kind: 'document', name };
        }
        return { attached: false, name };
      } catch {
        onError(`Could not read “${name}”.`);
        return { attached: false, name };
      }
    },
    [onError]
  );

  const removeAttachment = useCallback((id: string) => {
    setAttachments((previous) => previous.filter((item) => item.id !== id));
  }, []);

  const clearAttachments = useCallback(() => setAttachments([]), []);

  return {
    attachments,
    addAttachments,
    addLocalFileAttachment,
    removeAttachment,
    clearAttachments,
  };
}
