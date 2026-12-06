import React from 'react';
import { defineExtension, type GroveExtensionModule } from '@grove/sdk';
import { ChatWindowView } from './message/views/ChatWindowView';

const ext: GroveExtensionModule & Record<string, unknown> = {
  id: 'ai-chat',
  DashboardView: () => <ChatWindowView />,
  windows: {
    'ai-chat': () => <ChatWindowView />,
  },
};

export default defineExtension(ext);
