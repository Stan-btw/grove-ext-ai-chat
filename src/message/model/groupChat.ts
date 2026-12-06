import type { GroveAgent } from '../types';
import type { MessageItem } from '../types';

export type WireContent =
  | string
  | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;

function withDocuments(message: MessageItem): string {
  if (!message.documents?.length) return message.content;
  const blocks = message.documents
    .map((doc) => `<document name="${doc.name}">\n${doc.value}\n</document>`)
    .join('\n\n');
  return message.content ? `${message.content}\n\n${blocks}` : blocks;
}

export function wireContent(message: MessageItem): WireContent {
  const text = withDocuments(message);
  if (!message.images?.length) return text;
  return [
    ...(text ? [{ type: 'text' as const, text }] : []),
    ...message.images.map((url) => ({
      type: 'image_url' as const,
      image_url: { url },
    })),
  ];
}

export function findMentionedAgents(rawText: string, candidates: GroveAgent[]): GroveAgent[] {
  const cleanText = rawText.toLowerCase().replace(/[-_]/g, '');
  return candidates.filter((agent) => {
    const rawName = agent.name.toLowerCase().replace(/\s+/g, '');
    const rawId = agent.id.toLowerCase().replace(/[-_]/g, '');
    return (
      cleanText.includes(`@${rawName}`) ||
      cleanText.includes(`@${rawId}`) ||
      ((agent.id === 'vault-agent' || agent.name.toLowerCase().includes('opencode')) &&
        cleanText.includes('@opencode'))
    );
  });
}

export function buildTurnHistory(params: {
  conversation: MessageItem[];
  assistantId: string;
  targetAgent: GroveAgent;
  isGroup: boolean;
  candidateGroup: GroveAgent[];
  displayName: string;
}): Array<{ role: 'user' | 'assistant'; content: WireContent }> {
  const { conversation, assistantId, targetAgent, isGroup, candidateGroup, displayName } = params;

  const history = conversation
    .filter((m) => m.id !== assistantId)
    .filter((m) => (m.role === 'assistant' ? m.content.trim().length > 0 : true))
    .map((m) => {
      if (m.role === 'user') {
        return { role: 'user' as const, content: wireContent(m) };
      }
      if (isGroup && m.agentId && m.agentId !== targetAgent.id) {
        return {
          role: 'user' as const,
          content: `[${m.agentName || 'Agent'}]:\n${m.content}`,
        };
      }
      return { role: 'assistant' as const, content: wireContent(m) };
    });

  if (isGroup) {
    const peers = candidateGroup.filter((a) => a.id !== targetAgent.id);
    const peerNames = peers.map((a) => a.name).join(', ');
    const promptGuidance = `[Discussion de groupe]: Tu es dans une discussion avec ${displayName || "l'utilisateur"} et ${peerNames}. N'hésite pas à t'adresser directement aux autres participants (en les mentionnant ex: @${peers[0]?.name ?? 'Agent'}), à leur poser des questions, à commenter ce qu'ils viennent de dire ou à leur demander des précisions. Restez constructifs et concis.`;
    history.unshift({ role: 'user', content: promptGuidance });
  }

  return history;
}

const CONCLUSION_RE =
  /rien à ajouter|on est d'accord|parfait !|c'est tout bon|voilà qui résume|bonne continuation|à toi/i;

export function resolveNextGroupTurn(params: {
  generatedContent: string;
  targetAgent: GroveAgent;
  candidateGroup: GroveAgent[];
  turn: number;
}): { nextAgent: GroveAgent; shouldStop: boolean } {
  const { generatedContent, targetAgent, candidateGroup, turn } = params;
  const mentions = findMentionedAgents(generatedContent, candidateGroup).filter(
    (a) => a.id !== targetAgent.id
  );
  const others = candidateGroup.filter((a) => a.id !== targetAgent.id);
  const nextAgent =
    mentions.length > 0 ? mentions[0] : (others[turn % others.length] ?? candidateGroup[0]);

  const shouldStop =
    turn >= 1 &&
    ((!generatedContent.includes('?') && mentions.length === 0) ||
      CONCLUSION_RE.test(generatedContent));

  return { nextAgent, shouldStop };
}
