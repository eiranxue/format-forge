import { useState, useCallback, useEffect } from 'react';
import type { ConversionOptions, FileCategory, QuickPreset } from '@/types/converter';
import { cloneOptions } from '@/lib/formats';

const STORAGE_KEY = 'formatforge-custom-presets';

const CATEGORY_ACCENT: Record<FileCategory, string> = {
  image: 'indigo',
  video: 'violet',
  audio: 'fuchsia',
  pdf: 'rose',
  data: 'emerald',
  text: 'sky',
};

function loadStoredPresets(): QuickPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QuickPreset =>
        Boolean(item && typeof item === 'object' && typeof item.id === 'string' && typeof item.category === 'string'),
    );
  } catch {
    return [];
  }
}

export function useCustomPresets() {
  const [customPresets, setCustomPresets] = useState<QuickPreset[]>(loadStoredPresets);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(customPresets));
    } catch {
      // Ignore quota / storage failures
    }
  }, [customPresets]);

  const saveCustomPreset = useCallback(
    (
      title: string,
      description: string,
      category: FileCategory,
      targetFormat: string,
      options: ConversionOptions,
    ): QuickPreset => {
      const cloned = cloneOptions(options);
      const preset: QuickPreset = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        titleKey: '',
        descriptionKey: '',
        customTitle: title.trim() || `${category.toUpperCase()} → ${targetFormat.toUpperCase()}`,
        customDescription: description.trim() || `${targetFormat.toUpperCase()} custom preset`,
        isCustom: true,
        category,
        targetFormat,
        options: {
          image: cloned.image,
          video: cloned.video,
          audio: cloned.audio,
          pdf: cloned.pdf,
          data: cloned.data,
        },
        accent: CATEGORY_ACCENT[category] ?? 'indigo',
      };
      setCustomPresets((prev) => [preset, ...prev].slice(0, 24));
      return preset;
    },
    [],
  );

  const deleteCustomPreset = useCallback((id: string) => {
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
  }, []);

  return {
    customPresets,
    saveCustomPreset,
    deleteCustomPreset,
  };
}
