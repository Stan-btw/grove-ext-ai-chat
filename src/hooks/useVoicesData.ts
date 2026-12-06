import { useEffect, useState } from 'react';
import type { VoiceConfig } from '../types';

export function useVoicesData() {
  const [voices, setVoices] = useState<VoiceConfig[]>([]);

  useEffect(() => {
    let mounted = true;
    window.grove?.voices?.list?.().then((list: VoiceConfig[]) => {
      if (mounted && Array.isArray(list)) setVoices(list);
    }).catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  return { voices };
}
