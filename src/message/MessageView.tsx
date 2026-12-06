import React from 'react';
import { PanelLeftClose, PanelLeftOpen, Plus, X } from 'lucide-react';
import { MESSAGE_COMMANDS } from './commands';
import { MessageAgentsDialog } from './components/MessageAgentsDialog';
import { MessageCommandsDialog } from './components/MessageCommandsDialog';
import { MessageComposer } from './components/MessageComposer';
import { MessageLanding } from './components/MessageLanding';
import { MessageSessionsDialog } from './components/MessageSessionsDialog';
import { MessageStatusDialog } from './components/MessageStatusDialog';
import { MessageThread } from './components/MessageThread';
import { useMessageController } from './hooks/useMessageController';
import type { MessageViewProps } from './types';

export function MessageView(props: MessageViewProps) {
  const {
    embedded = false,
    standalone = false,
    onClose,
    agentSwitcher,
    sidebarOpen,
    onToggleSidebar,
    starterPrompts,
  } = props;

  const ctrl = useMessageController(props);
  const {
    agents,
    participants,
    activeAgent,
    isGroup,
    displayName,
    sessionKey,
    messages,
    input,
    setInput,
    isStreaming,
    toolActivity,
    error,
    setError,
    notice,
    setNotice,
    activeDialog,
    setActiveDialog,
    thinkingMode,
    toggleThinking,
    attachments,
    addAttachments,
    removeAttachment,
    audio,
    handleSend,
    handleStop,
    handleSelectSession,
    handleSelectAgent,
    handleSelectSoleAgent,
    handleAddParticipant,
    handleRemoveParticipant,
    handleNewConversation,
    handlePaletteCommand,
  } = ctrl;

  const composerNode = (
    <MessageComposer
      value={input}
      onChange={setInput}
      onSend={() => void handleSend()}
      onStop={handleStop}
      onAddAttachments={addAttachments}
      onRemoveAttachment={removeAttachment}
      attachments={attachments}
      isStreaming={isStreaming}
      autoFocus
      compact={messages.length > 0}
      placeholder={
        isGroup
          ? `Message au groupe (${participants.map((a) => a.name).join(', ')})... (/ ou @ pour cibler)`
          : messages.length > 0
            ? 'Reply… (/ for commands)'
            : 'Write a message… (/ for commands)'
      }
      commands={MESSAGE_COMMANDS}
      thinkingMode={thinkingMode}
      onToggleThinking={toggleThinking}
      dictationState={audio.dictation.state}
      dictationError={audio.dictation.error}
      onToggleDictation={audio.handleToggleDictation}
      liveActive={audio.live.active}
      livePhase={audio.live.phase}
      liveError={audio.live.error}
      onToggleLive={() => audio.handleToggleLive(() => void handleStop())}
      onInterruptLive={() => {
        void handleStop({ keepLive: true });
        audio.live.interrupt();
      }}
      autoSpeakEnabled={audio.autoSpeakEnabled}
      isAutoSpeaking={audio.isAutoSpeaking}
      onToggleAutoSpeak={audio.toggleAutoSpeak}
    />
  );

  return (
    <div
      className={`relative flex h-full min-h-0 flex-col overflow-hidden bg-none ${embedded ? 'is-embedded' : ''
        } ${standalone ? 'is-standalone' : ''}`}
    >
      {(embedded || onToggleSidebar) && (
        <header className="flex shrink-0 items-center justify-between gap-2  px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            {onToggleSidebar && (
              <button
                type="button"
                onClick={onToggleSidebar}
                title={sidebarOpen ? 'Masquer la sidebar' : 'Afficher la sidebar'}
                aria-label={sidebarOpen ? 'Masquer la sidebar' : 'Afficher la sidebar'}
                className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {sidebarOpen ? <PanelLeftClose size={14} /> : <PanelLeftOpen size={14} />}
              </button>
            )}
            {embedded && activeAgent && (
              <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
                <span>{activeAgent.icon || '✦'}</span>
                <span className="truncate">{activeAgent.name}</span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1">
            {agentSwitcher}
            <button
              type="button"
              onClick={handleNewConversation}
              title="Nouvelle conversation"
              aria-label="Nouvelle conversation"
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Plus size={14} />
            </button>
            {onClose && !standalone && (
              <button
                type="button"
                onClick={onClose}
                title="Fermer"
                aria-label="Fermer"
                className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </header>
      )}

      {messages.length === 0 ? (
        <MessageLanding
          agent={activeAgent}
          agents={agents}
          participants={participants}
          onSelectAgent={handleSelectAgent}
          onRemoveParticipant={handleRemoveParticipant}
          onOpenParticipants={() => setActiveDialog('agents')}
          userName={displayName}
          composer={composerNode}
          starterPrompts={starterPrompts}
          onSelectPrompt={(prompt) => void handleSend(prompt)}
          agentSwitcher={agentSwitcher}
          embedded={embedded}
        />
      ) : (
        <MessageThread
          messages={messages}
          isStreaming={isStreaming}
          toolActivity={toolActivity}
          composer={composerNode}
        />
      )}

      <MessageSessionsDialog
        open={activeDialog === 'sessions'}
        activeSessionKey={sessionKey}
        onClose={() => setActiveDialog(null)}
        onSelect={handleSelectSession}
      />

      <MessageAgentsDialog
        open={activeDialog === 'agents'}
        agents={agents}
        participants={participants}
        activeAgent={activeAgent}
        onSelectSoleAgent={(agent) => {
          handleSelectSoleAgent(agent);
          setActiveDialog(null);
        }}
        onAddParticipant={handleAddParticipant}
        onRemoveParticipant={handleRemoveParticipant}
        onClose={() => setActiveDialog(null)}
      />

      <MessageCommandsDialog
        open={activeDialog === 'commands'}
        commands={MESSAGE_COMMANDS}
        onClose={() => setActiveDialog(null)}
        onRun={handlePaletteCommand}
      />

      <MessageStatusDialog
        open={activeDialog === 'status'}
        agent={activeAgent}
        onClose={() => setActiveDialog(null)}
      />

      {notice && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-popover px-3.5 py-1.5 text-xs text-popover-foreground shadow-lg"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss"
            className="text-muted-foreground hover:text-foreground"
          >
            ×
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-destructive/40 bg-popover px-3.5 py-1.5 text-xs text-destructive shadow-lg"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss"
            className="text-muted-foreground hover:text-foreground"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
