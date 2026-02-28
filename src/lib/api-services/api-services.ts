/**
 * Available services that can have API keys
 */
export const AVAILABLE_SERVICES = [
  {
    name: 'openai',
    label: 'OpenAI',
    description: 'Used for AI enrichment and research tasks',
    placeholder: 'sk-proj-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    link: 'https://platform.openai.com/api-keys',
  },
  {
    name: 'gemini',
    label: 'Google Gemini',
    description: 'Used for AI enrichment and research tasks',
    placeholder: 'AIzaSyxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    link: 'https://aistudio.google.com/app/apikey',
  },
  {
    name: 'anthropic',
    label: 'Anthropic Claude',
    description: 'Used for AI enrichment and research tasks',
    placeholder: 'sk-ant-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    link: 'https://console.anthropic.com/settings/keys',
  },
  {
    name: 'deepseek',
    label: 'DeepSeek',
    description: 'Used for AI enrichment and research tasks',
    placeholder: 'sk-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    link: 'https://platform.deepseek.com/',
  },
  {
    name: 'openrouter',
    label: 'OpenRouter',
    description: 'Unified API for 300+ AI models (OpenAI, Anthropic, Google, Meta, etc.)',
    placeholder: 'sk-or-v1-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    link: 'https://openrouter.ai/settings/keys',
  },
  {
    name: 'brave',
    label: 'Brave Search',
    description: 'Used for Eagle research web search',
    placeholder: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    link: 'https://api.search.brave.com/app/dashboard',
  },
  {
    name: 'tavily',
    label: 'Tavily',
    description: 'Used for Hawk AI research web search and extraction',
    placeholder: 'tvly-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    link: 'https://app.tavily.com/home',
  },
];
