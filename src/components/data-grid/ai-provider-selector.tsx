'use client';

import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Key } from 'lucide-react';

// Base provider configurations (models shared between BYOK and non-BYOK)
// Note: Non-BYOK uses Azure AI Foundry, so model names should match Azure deployments
export const AI_PROVIDER_CONFIGS = {
  openai: {
    name: 'OpenAI',
    models: {
      // Azure deployment names for GPT models (newest models)
      // GPT-5.1: gpt-5.1, gpt-5.1-chat (reasoning models)
      // GPT-5: gpt-5, gpt-5-mini, gpt-5-nano, gpt-5-chat, gpt-5-pro (reasoning)
      // GPT-4.1: gpt-4.1, gpt-4.1-mini, gpt-4.1-nano
      // Note: GPT-3.5 is "gpt-35-turbo" (no dot) on Azure
      default: ['gpt-5-mini', 'gpt-5-nano', 'gpt-4o-mini', 'gpt-4o'],
      fast: ['gpt-4o-mini', 'gpt-4o'],
      reasoning: ['gpt-5-mini', 'gpt-5-nano', 'gpt-4o-mini', 'gpt-4o'],
    },
  },
  gemini: {
    name: 'Google Gemini',
    models: {
      default: [
        'gemini-3-pro-preview',
        'gemini-2.5-flash-lite',
        'gemini-2.5-pro',
        'gemini-2.0-flash',
      ],
      fast: [
        'gemini-2.5-flash-lite',
        'gemini-2.5-flash',
        'gemini-2.0-flash-lite',
        'gemini-2.0-flash',
      ],
      reasoning: [
        'gemini-3-pro-preview',
        'gemini-2.5-pro',
        'gemini-2.5-flash',
        'gemini-2.0-flash',
      ],
    },
  },
  anthropic: {
    name: 'Anthropic Claude',
    models: {
      // Azure deployment names for Claude models (use hyphens, not dots)
      // These should match your Azure AI Foundry deployment names
      default: ['claude-sonnet-4-5', 'claude-opus-4-5', 'claude-haiku-4-5'],
      fast: ['claude-sonnet-4-5','claude-haiku-4-5'],
      reasoning: ['claude-sonnet-4-5', 'claude-opus-4-5'],
    },
  },
  deepseek: {
    name: 'DeepSeek',
    models: {
      // Azure AI Foundry DeepSeek models
      // DeepSeek-R1 series: reasoning models
      // DeepSeek-V3 series: general models
      default: ['DeepSeek-R1-0528', 'DeepSeek-V3-0324'],
      fast: ['DeepSeek-V3-0324'],
      reasoning: ['DeepSeek-R1-0528', 'DeepSeek-V3-0324'],
    },
  },
  xai: {
    name: 'xAI Grok',
    models: {
      // Azure AI Foundry xAI Grok models
      // grok-4: latest (requires registration)
      // grok-3: general purpose
      default: ['grok-3', 'grok-4-fast-reasoning', 'grok-4-fast-non-reasoning','grok-3-mini'],
      fast: ['grok-3-mini', 'grok-4-fast-non-reasoning'],
      reasoning: ['grok-3', 'grok-4-fast-reasoning', 'grok-4-fast-non-reasoning','grok-3-mini'],
    },
  },
  openrouter: {
    name: 'OpenRouter',
    models: {
      // OpenRouter supports 300+ models via free-text input (format: provider/model)
      // These are empty because users type model IDs directly
      default: [] as readonly string[],
      fast: [] as readonly string[],
      reasoning: [] as readonly string[],
    },
  },
} as const;

// Provider selection options (BYOK and non-BYOK variants)
// Non-BYOK options use Azure AI Foundry behind the scenes (system keys)
// BYOK options use direct provider APIs (user's keys)
export const PROVIDER_OPTIONS = [
  // System API key options - these route through Azure AI Foundry
  { key: 'openai', provider: 'openai', name: 'OpenAI', byok: false },
  { key: 'deepseek', provider: 'deepseek', name: 'DeepSeek', byok: false },
  { key: 'xai', provider: 'xai', name: 'xAI Grok', byok: false },
  { key: 'gemini', provider: 'gemini', name: 'Google Gemini', byok: false },
  // BYOK options - these use direct provider APIs
  { key: 'openai-byok', provider: 'openai', name: 'OpenAI (BYOK)', byok: true },
  { key: 'anthropic-byok', provider: 'anthropic', name: 'Anthropic Claude (BYOK)', byok: true },
  { key: 'deepseek-byok', provider: 'deepseek', name: 'DeepSeek (BYOK)', byok: true },
  { key: 'gemini-byok', provider: 'gemini', name: 'Google Gemini (BYOK)', byok: true },
  { key: 'openrouter-byok', provider: 'openrouter', name: 'OpenRouter (BYOK)', byok: true },
] as const;

// Legacy export for backwards compatibility
export const AI_PROVIDERS = AI_PROVIDER_CONFIGS;

export type AIProvider = keyof typeof AI_PROVIDER_CONFIGS;
export type ProviderOptionKey = typeof PROVIDER_OPTIONS[number]['key'];

// Helper to get provider config from option key
export function getProviderFromOptionKey(optionKey: ProviderOptionKey): { provider: AIProvider; byok: boolean } {
  const option = PROVIDER_OPTIONS.find(o => o.key === optionKey);
  if (!option) {
    return { provider: 'gemini', byok: false };
  }
  return { provider: option.provider as AIProvider, byok: option.byok };
}

interface AiProviderSelectorProps {
  provider: AIProvider;
  useBYOK: boolean;
  reasoningModel: string;
  scrapingModel: string;
  onProviderChange: (provider: AIProvider, useBYOK: boolean) => void;
  onReasoningModelChange: (model: string) => void;
  onScrapingModelChange: (model: string) => void;
  label?: string;
  showScrapingModel?: boolean;
}

export function AiProviderSelector({
  provider,
  useBYOK,
  reasoningModel,
  scrapingModel,
  onProviderChange,
  onReasoningModelChange,
  onScrapingModelChange,
  label = 'AI Provider & Models',
  showScrapingModel = true,
}: AiProviderSelectorProps) {
  const getModelsForProvider = (p: AIProvider, byok: boolean) => {
    // OpenAI BYOK: Use direct API model names (e.g., gpt-5.2, o1, o3)
    // OpenAI non-BYOK: Use Azure AI Foundry deployment names (gpt-5, gpt-5-mini, etc.)
    if (p === 'openai' && byok) {
      return {
        default: ['gpt-5.2', 'gpt-5.1', 'gpt-5', 'gpt-5-mini', 'gpt-5-nano', 'gpt-o3', 'gpt-o4-mini'],
        fast: ['gpt-4.1-nano', 'gpt-4.1-mini', 'gpt-4o-mini', 'gpt-4'],
        reasoning: ['gpt-5.2', 'gpt-5.1', 'gpt-5', 'gpt-5-mini', 'gpt-5-nano', 'gpt-o3', 'gpt-o4-mini'],
      };
    }
    
    // DeepSeek BYOK: Use direct API model names
    if (p === 'deepseek' && byok) {
      return {
        default: ['deepseek-chat'],
        fast: ['deepseek-chat'],
        reasoning: ['deepseek-reasoner', 'deepseek-chat'],
      };
    }
    
    return AI_PROVIDER_CONFIGS[p].models;
  };

  const providerModels = getModelsForProvider(provider, useBYOK);
  const reasoningModels = providerModels.reasoning;
  const fastModels = providerModels.fast;

  // Get current option key from provider + byok state
  const currentOptionKey = useBYOK ? `${provider}-byok` : provider;

  // OpenRouter uses free-text model input (300+ models)
  const isOpenRouter = provider === 'openrouter';

  const handleProviderOptionChange = (optionKey: string) => {
    const { provider: newProvider, byok } = getProviderFromOptionKey(optionKey as ProviderOptionKey);
    onProviderChange(newProvider, byok);
    // OpenRouter: clear models so user types their own
    if (newProvider === 'openrouter') {
      onReasoningModelChange('');
      onScrapingModelChange('');
      return;
    }
    // Auto-select first models of new provider
    const models = getModelsForProvider(newProvider, byok);
    const firstReasoningModel = models.reasoning[0];
    const firstFastModel = models.fast[0];
    onReasoningModelChange(firstReasoningModel);
    onScrapingModelChange(showScrapingModel ? firstFastModel : firstReasoningModel);
  };

  return (
    <div className="space-y-3">
      <Label>{label}</Label>
      
      {/* Provider Selector - Full Width */}
      <div className="space-y-2">
        <Label className="text-xs text-muted-foreground">Provider</Label>
        <Select value={currentOptionKey} onValueChange={handleProviderOptionChange}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PROVIDER_OPTIONS.map((option) => (
              <SelectItem key={option.key} value={option.key} disabled={!option.byok}>
                <span className="flex items-center gap-2">
                  {option.name}
                  {option.byok && (
                    <Key className="h-3 w-3 text-amber-500" />
                  )}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {useBYOK && (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            Using your own API key for {AI_PROVIDER_CONFIGS[provider].name}
          </p>
        )}
      </div>

      {/* Model Selectors */}
      <div className={showScrapingModel ? "grid grid-cols-2 gap-3" : "grid grid-cols-1 gap-3"}>
        {/* Reasoning Model */}
        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground">
            {isOpenRouter ? 'Model' : 'Reasoning Model'}
          </Label>
          {isOpenRouter ? (
            <Input
              value={reasoningModel}
              onChange={(e) => onReasoningModelChange(e.target.value)}
              placeholder="e.g. openai/gpt-4o"
            />
          ) : (
            <Select value={reasoningModel} onValueChange={onReasoningModelChange}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {reasoningModels.map((modelName) => (
                  <SelectItem key={modelName} value={modelName}>
                    {modelName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        {showScrapingModel && (
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">
              {isOpenRouter ? 'Fast Model' : 'Scraping Model'}
            </Label>
            {isOpenRouter ? (
              <Input
                value={scrapingModel}
                onChange={(e) => onScrapingModelChange(e.target.value)}
                placeholder="e.g. openai/gpt-4o-mini"
              />
            ) : (
              <Select value={scrapingModel} onValueChange={onScrapingModelChange}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {fastModels.map((modelName) => (
                    <SelectItem key={modelName} value={modelName}>
                      {modelName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
