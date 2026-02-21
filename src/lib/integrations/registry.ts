/**
 * Integration Registry - Defines all available integrations (providers + actions)
 * 
 * This registry is the single source of truth for integration definitions.
 * To add a new integration:
 * 1. Add the provider to PROVIDERS if it doesn't exist
 * 2. Add the integration definition to INTEGRATIONS
 * 3. Implement the corresponding handler in the AWS worker
 */

// ============================================================================
// Types
// ============================================================================

export type IntegrationInputType = 'string' | 'email' | 'url' | 'number' | 'template_select' | 'folder_select' | 'template_string';

export interface IntegrationInput {
  key: string;
  label: string;
  description?: string;
  required: boolean;
  type: IntegrationInputType;
  placeholder?: string;
}

export interface IntegrationOutput {
  primaryField: string; // The main field to display (e.g., "email")
  storeMode: 'primary_only' | 'full_object'; // How to store the result
}

export interface IntegrationProvider {
  key: string;
  name: string;
  description: string;
  website: string;
  logo?: string; // URL or path to logo
  authType: 'api_key' | 'oauth'; // Auth method
  authLabel: string; // e.g., "API Key", "Access Token", "Google Account"
  oauthScopes?: string[]; // Required OAuth scopes (if authType is oauth)
}

export interface IntegrationDefinition {
  key: string; // Unique key: "provider.action" (e.g., "prospeo.find_email")
  providerKey: string;
  actionKey: string;
  name: string; // Display name (e.g., "Find Email")
  description: string;
  tags: string[]; // For search (e.g., ["email finder", "enrichment", "prospeo"])
  inputs: IntegrationInput[];
  output: IntegrationOutput;
  // API configuration (used by AWS worker)
  endpoint: {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    url: string; // The actual API endpoint
    authHeader: string; // Header name for API key (e.g., "X-KEY")
  };
  // Rate limiting info (for UI display)
  rateLimit?: {
    requestsPerSecond?: number;
    requestsPerMinute?: number;
  };
  // Credit cost (if applicable)
  creditCost?: number;
  // Dynamic inputs (placeholders extracted from template at runtime)
  dynamicInputs?: boolean;
}

// ============================================================================
// Providers
// ============================================================================

export const PROVIDERS: Record<string, IntegrationProvider> = {
  prospeo: {
    key: 'prospeo',
    name: 'Prospeo',
    description: 'B2B email finder and verification platform',
    website: 'https://prospeo.io',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  zerobounce: {
    key: 'zerobounce',
    name: 'ZeroBounce',
    description: 'Email validation and deliverability platform',
    website: 'https://zerobounce.net',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  tomba: {
    key: 'tomba',
    name: 'Tomba',
    description: 'Email finder, verifier, and enrichment platform for B2B prospecting',
    website: 'https://tomba.io',
    authType: 'api_key',
    authLabel: 'API Key:Secret (ta_xxxx:ts_xxxx)',
  },
  companyenrich: {
    key: 'companyenrich',
    name: 'CompanyEnrich',
    description: 'Company data enrichment, search, and lead generation platform',
    website: 'https://companyenrich.com',
    authType: 'api_key',
    authLabel: 'API Token',
  },
  proxycurl: {
    key: 'proxycurl',
    name: 'Proxycurl',
    description: 'LinkedIn profile and company data API — scrape LinkedIn legally at scale',
    website: 'https://nubela.co/proxycurl',
    authType: 'api_key',
    authLabel: 'API Key (Bearer Token)',
  },
  brandfetch: {
    key: 'brandfetch',
    name: 'BrandFetch',
    description: 'Company brand assets API — logos, colors, fonts, and banner images for any domain',
    website: 'https://brandfetch.com',
    authType: 'api_key',
    authLabel: 'API Key (Bearer Token)',
  },
  predictleads: {
    key: 'predictleads',
    name: 'PredictLeads',
    description: 'Company signals API — hiring intent, job postings, product launches, and growth signals',
    website: 'https://predictleads.com',
    authType: 'api_key',
    authLabel: 'API Token',
  },
  datagma: {
    key: 'datagma',
    name: 'Datagma',
    description: 'B2B enrichment with real-time data — job change detection, contact enrichment, waterfall',
    website: 'https://datagma.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  thecompaniesapi: {
    key: 'thecompaniesapi',
    name: 'TheCompaniesAPI',
    description: 'Company data, tech stack detection, and job postings — built by an indie developer',
    website: 'https://thecompaniesapi.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  similartech: {
    key: 'similartech',
    name: 'SimilarTech',
    description: 'Technology tracking and analytics — find what technologies any website uses',
    website: 'https://similartech.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  diffbot: {
    key: 'diffbot',
    name: 'Diffbot',
    description: 'Knowledge graph and web data extraction — company data, news, articles, and entities',
    website: 'https://diffbot.com',
    authType: 'api_key',
    authLabel: 'API Token',
  },
  ipqualityscore: {
    key: 'ipqualityscore',
    name: 'IPQualityScore',
    description: 'Fraud scoring for phone numbers, emails, and IP addresses — detect bots, spam, and risk',
    website: 'https://ipqualityscore.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  sendspark: {
    key: 'sendspark',
    name: 'Sendspark',
    description: 'Personalized video creation at scale — auto-generate videos with prospect names and data',
    website: 'https://sendspark.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  scrapingbee: {
    key: 'scrapingbee',
    name: 'ScrapingBee',
    description: 'Web scraping API with JavaScript rendering — extract data from any website',
    website: 'https://scrapingbee.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  apify: {
    key: 'apify',
    name: 'Apify',
    description: 'Web scraping platform with pre-built actors for Google Maps, Yelp, Yellow Pages, and more',
    website: 'https://apify.com',
    authType: 'api_key',
    authLabel: 'API Token',
  },
  scrapingdog: {
    key: 'scrapingdog',
    name: 'ScrapingDog',
    description: 'Web scraping API + Google SERP results extraction',
    website: 'https://scrapingdog.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  mailreach: {
    key: 'mailreach',
    name: 'MailReach',
    description: 'Email deliverability scoring — test inbox placement and sending reputation',
    website: 'https://mailreach.co',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  clearout: {
    key: 'clearout',
    name: 'Clearout',
    description: 'Email verification with catch-all detection and risk scoring',
    website: 'https://clearout.io',
    authType: 'api_key',
    authLabel: 'API Token',
  },
  emailrep: {
    key: 'emailrep',
    name: 'Emailrep.io',
    description: 'Email reputation and risk scoring — is this email trustworthy or spammy?',
    website: 'https://emailrep.io',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  enrow: {
    key: 'enrow',
    name: 'Enrow',
    description: 'High-accuracy email finder for B2B prospecting',
    website: 'https://enrow.io',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  findymail: {
    key: 'findymail',
    name: 'FindyMail',
    description: 'Email finder and verifier — works with LinkedIn and Sales Navigator exports',
    website: 'https://findymail.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  dropcontact: {
    key: 'dropcontact',
    name: 'Dropcontact',
    description: 'GDPR-compliant B2B enrichment — no database, all data found in real-time',
    website: 'https://dropcontact.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  hunter: {
    key: 'hunter',
    name: 'Hunter',
    description: 'Domain email search, email finder, and verifier — 100M+ professional contacts',
    website: 'https://hunter.io',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  snov: {
    key: 'snov',
    name: 'Snov.io',
    description: 'Email finder + verifier + drip campaigns — all-in-one outreach API',
    website: 'https://snov.io',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  voilanorbert: {
    key: 'voilanorbert',
    name: 'VoilaNorbert',
    description: 'Email finder with confidence scoring — find anyone\'s professional email',
    website: 'https://voilanorbert.com',
    authType: 'api_key',
    authLabel: 'API Token',
  },
  anymailfinder: {
    key: 'anymailfinder',
    name: 'Anymail Finder',
    description: 'Email finder — only charges for verified emails, pay-per-result model',
    website: 'https://anymailfinder.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  getprospect: {
    key: 'getprospect',
    name: 'GetProspect',
    description: 'Email finder + LinkedIn scraping + B2B contact database',
    website: 'https://getprospect.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  leadmagic: {
    key: 'leadmagic',
    name: 'LeadMagic',
    description: 'Waterfall email + phone enrichment — tries multiple data sources automatically',
    website: 'https://leadmagic.io',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  kaspr: {
    key: 'kaspr',
    name: 'Kaspr',
    description: 'LinkedIn email + phone finder — real-time B2B contact data',
    website: 'https://kaspr.io',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  lusha: {
    key: 'lusha',
    name: 'Lusha',
    description: 'B2B contact data — emails, phone numbers, and company enrichment from LinkedIn',
    website: 'https://lusha.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  securitytrails: {
    key: 'securitytrails',
    name: 'SecurityTrails',
    description: 'DNS history, WHOIS data, subdomain discovery, and IP intelligence',
    website: 'https://securitytrails.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  whoisxmlapi: {
    key: 'whoisxmlapi',
    name: 'WhoisXML API',
    description: 'WHOIS, DNS, IP, and domain intelligence — 50+ API products',
    website: 'https://whoisxmlapi.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  domaintools: {
    key: 'domaintools',
    name: 'DomainTools',
    description: 'Domain and IP intelligence — WHOIS, risk scoring, domain history',
    website: 'https://domaintools.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  lob: {
    key: 'lob',
    name: 'Lob',
    description: 'Address verification + send postcards and letters via API — physical outreach at scale',
    website: 'https://lob.com',
    authType: 'api_key',
    authLabel: 'API Key (Test or Live)',
  },
  postgrid: {
    key: 'postgrid',
    name: 'PostGrid',
    description: 'Address verification and direct mail automation — postcards, letters, cheques',
    website: 'https://postgrid.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  smarty: {
    key: 'smarty',
    name: 'Smarty',
    description: 'Address validation, autocomplete, and geocoding (formerly SmartyStreets)',
    website: 'https://smarty.com',
    authType: 'api_key',
    authLabel: 'Auth Token',
  },
  handwrytten: {
    key: 'handwrytten',
    name: 'Handwrytten',
    description: 'Send handwritten notes at scale via API — real pen robots for personal outreach',
    website: 'https://handwrytten.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  instantly: {
    key: 'instantly',
    name: 'Instantly',
    description: 'Cold email platform — add leads to campaigns and sequences via API',
    website: 'https://instantly.ai',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  lemlist: {
    key: 'lemlist',
    name: 'Lemlist',
    description: 'Cold outreach (email + LinkedIn) — push leads to sequences via API',
    website: 'https://lemlist.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  woodpecker: {
    key: 'woodpecker',
    name: 'Woodpecker',
    description: 'Cold email automation — add prospects and manage campaigns via API',
    website: 'https://woodpecker.co',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  smartlead: {
    key: 'smartlead',
    name: 'SmartLead',
    description: 'Cold email at scale with unlimited mailboxes — add leads to campaigns',
    website: 'https://smartlead.ai',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  crunchbase: {
    key: 'crunchbase',
    name: 'Crunchbase',
    description: 'Company data, funding rounds, investors, acquisitions — the startup database',
    website: 'https://crunchbase.com',
    authType: 'api_key',
    authLabel: 'User Key',
  },
  opencorporates: {
    key: 'opencorporates',
    name: 'OpenCorporates',
    description: 'Company registration data worldwide — 200M+ companies, open data',
    website: 'https://opencorporates.com',
    authType: 'api_key',
    authLabel: 'API Token',
  },
  tracxn: {
    key: 'tracxn',
    name: 'Tracxn',
    description: 'Startup data + funding + competitive landscape intelligence',
    website: 'https://tracxn.com',
    authType: 'api_key',
    authLabel: 'Access Token',
  },
  dealroom: {
    key: 'dealroom',
    name: 'Dealroom',
    description: 'Startup ecosystem data — funding, growth metrics, strong in Europe',
    website: 'https://dealroom.co',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  phantombuster: {
    key: 'phantombuster',
    name: 'PhantomBuster',
    description: 'Social media automation + data extraction — LinkedIn, Twitter, Instagram, Google Maps',
    website: 'https://phantombuster.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  tweetscout: {
    key: 'tweetscout',
    name: 'Tweetscout',
    description: 'Twitter/X analytics + audience intelligence — followers, engagement, interests',
    website: 'https://tweetscout.io',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  socialdata: {
    key: 'socialdata',
    name: 'SocialData',
    description: 'Twitter/X API alternative — profile data, tweets, followers at lower cost',
    website: 'https://socialdata.tools',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  sendoso: {
    key: 'sendoso',
    name: 'Sendoso',
    description: 'Send gifts, swag, eGifts, and handwritten notes to prospects via API',
    website: 'https://sendoso.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  reachdesk: {
    key: 'reachdesk',
    name: 'Reachdesk',
    description: 'Direct mail + digital gifting for B2B sales — send gifts to close deals',
    website: 'https://reachdesk.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  alyce: {
    key: 'alyce',
    name: 'Alyce',
    description: 'AI-powered personal gifting for sales — send curated gifts to prospects',
    website: 'https://alyce.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  tye: {
    key: 'tye',
    name: 'Tye',
    description: 'Data quality + duplicate detection for CRM data — find and merge duplicates',
    website: 'https://tye.io',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  neverbounce: {
    key: 'neverbounce',
    name: 'NeverBounce',
    description: 'Bulk email verification + list cleaning — 99.9% accuracy guarantee',
    website: 'https://neverbounce.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  briteverify: {
    key: 'briteverify',
    name: 'BriteVerify',
    description: 'Real-time email, phone, and address verification',
    website: 'https://briteverify.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  g2: {
    key: 'g2',
    name: 'G2',
    description: 'Software review data + ratings — the #1 B2B software review platform',
    website: 'https://g2.com',
    authType: 'api_key',
    authLabel: 'API Token',
  },
  trustpilot: {
    key: 'trustpilot',
    name: 'Trustpilot',
    description: 'Business review data — ratings, reviews, trust scores for any company',
    website: 'https://trustpilot.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  birdeye: {
    key: 'birdeye',
    name: 'Birdeye',
    description: 'Review aggregation from 200+ sites — Google, Yelp, Facebook, and more',
    website: 'https://birdeye.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  coresignal: {
    key: 'coresignal',
    name: 'Coresignal',
    description: 'Company data from public sources — employees, tech stack, job postings, growth signals',
    website: 'https://coresignal.com',
    authType: 'api_key',
    authLabel: 'API Key (Bearer Token)',
  },
  adzuna: {
    key: 'adzuna',
    name: 'Adzuna',
    description: 'Job posting data across 16 countries — find companies hiring for specific roles',
    website: 'https://adzuna.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  arbeitnow: {
    key: 'arbeitnow',
    name: 'Arbeitnow',
    description: 'Job board with free API — remote and tech job listings',
    website: 'https://arbeitnow.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  peopledatalabs: {
    key: 'peopledatalabs',
    name: 'People Data Labs',
    description: 'Person + company data API — 1.5B+ profiles, firmographic data, employee info',
    website: 'https://peopledatalabs.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  fixer: {
    key: 'fixer',
    name: 'Fixer',
    description: 'Currency exchange rates API — 170+ currencies, real-time and historical data',
    website: 'https://fixer.io',
    authType: 'api_key',
    authLabel: 'Access Key',
  },
  exchangerateapi: {
    key: 'exchangerateapi',
    name: 'ExchangeRate-API',
    description: 'Simple currency conversion API — exchange rates for 160+ currencies',
    website: 'https://exchangerate-api.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  openexchangerates: {
    key: 'openexchangerates',
    name: 'Open Exchange Rates',
    description: 'Currency data API — exchange rates, historical data, and conversion',
    website: 'https://openexchangerates.org',
    authType: 'api_key',
    authLabel: 'App ID',
  },
  screenshotone: {
    key: 'screenshotone',
    name: 'ScreenshotOne',
    description: 'Website screenshot API — full page, element capture, and PDF generation',
    website: 'https://screenshotone.com',
    authType: 'api_key',
    authLabel: 'Access Key',
  },
  urlbox: {
    key: 'urlbox',
    name: 'Urlbox',
    description: 'Website screenshot and rendering API — pixel-perfect screenshots at scale',
    website: 'https://urlbox.io',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  screenshotlayer: {
    key: 'screenshotlayer',
    name: 'Screenshotlayer',
    description: 'Simple screenshot API — capture any website as an image',
    website: 'https://screenshotlayer.com',
    authType: 'api_key',
    authLabel: 'Access Key',
  },
  textmagic: {
    key: 'textmagic',
    name: 'Textmagic',
    description: 'Business SMS API — send and receive text messages at scale',
    website: 'https://textmagic.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  clicksend: {
    key: 'clicksend',
    name: 'ClickSend',
    description: 'Multi-channel messaging — SMS, MMS, voice, fax, post via API',
    website: 'https://clicksend.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  messagebird: {
    key: 'messagebird',
    name: 'MessageBird',
    description: 'SMS + WhatsApp + chat API — omnichannel messaging platform',
    website: 'https://bird.com',
    authType: 'api_key',
    authLabel: 'Access Key',
  },
  reversecontact: {
    key: 'reversecontact',
    name: 'ReverseContact',
    description: 'Reverse email lookup — find the LinkedIn profile behind any email address',
    website: 'https://reversecontact.com',
    authType: 'api_key',
    authLabel: 'API Key (Bearer Token)',
  },
  humanlinker: {
    key: 'humanlinker',
    name: 'Humanlinker',
    description: 'AI-powered personalized icebreakers and cold outreach messages for sales',
    website: 'https://www.humanlinker.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  abstractapi: {
    key: 'abstractapi',
    name: 'Abstract API',
    description: 'Suite of micro-APIs — email validation, IP geolocation, VAT validation, and more',
    website: 'https://www.abstractapi.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  hyperise: {
    key: 'hyperise',
    name: 'Hyperise',
    description: 'Personalized image and GIF generation for outreach — add prospect name, company, and logo to images at scale',
    website: 'https://hyperise.com',
    authType: 'api_key',
    authLabel: 'API Token',
  },
  numverify: {
    key: 'numverify',
    name: 'Numverify',
    description: 'Phone number validation, carrier lookup, and line type detection API',
    website: 'https://numverify.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  wappalyzer: {
    key: 'wappalyzer',
    name: 'Wappalyzer',
    description: 'Technology detection and website profiling — identify the tech stack behind any website',
    website: 'https://www.wappalyzer.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  piloterr: {
    key: 'piloterr',
    name: 'Piloterr',
    description: 'Web scraping and data enrichment API with 50+ endpoints across 25+ platforms',
    website: 'https://piloterr.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  serperdev: {
    key: 'serperdev',
    name: 'Serper.dev',
    description: 'Google SERP API — fast, affordable search results data for SEO and research',
    website: 'https://serper.dev',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  serpapi: {
    key: 'serpapi',
    name: 'SerpAPI',
    description: 'Search engine results API — Google, Bing, YouTube, and more SERP data',
    website: 'https://serpapi.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  ipinfo: {
    key: 'ipinfo',
    name: 'ipinfo.io',
    description: 'IP geolocation + company detection + ASN data — identify visitors by IP',
    website: 'https://ipinfo.io',
    authType: 'api_key',
    authLabel: 'Access Token',
  },
  ipapi: {
    key: 'ipapi',
    name: 'ip-api.com',
    description: 'Free IP geolocation API — country, city, ISP, timezone by IP address',
    website: 'https://ip-api.com',
    authType: 'api_key',
    authLabel: 'API Key (optional for free tier)',
  },
  ip2location: {
    key: 'ip2location',
    name: 'IP2Location',
    description: 'IP geolocation + proxy detection + threat intelligence',
    website: 'https://www.ip2location.io',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  kickbox: {
    key: 'kickbox',
    name: 'Kickbox',
    description: 'Email verification + deliverability scoring API',
    website: 'https://kickbox.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  emailable: {
    key: 'emailable',
    name: 'Emailable',
    description: 'Email verification API — real-time and bulk email validation',
    website: 'https://emailable.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  debounce: {
    key: 'debounce',
    name: 'DeBounce',
    description: 'Email verification + disposable email detection API',
    website: 'https://debounce.io',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  millionverifier: {
    key: 'millionverifier',
    name: 'MillionVerifier',
    description: 'Bulk email verification API — high speed, low cost',
    website: 'https://millionverifier.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  emaillistverify: {
    key: 'emaillistverify',
    name: 'EmailListVerify',
    description: 'Email list cleaning + real-time email verification API',
    website: 'https://emaillistverify.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  builtwith: {
    key: 'builtwith',
    name: 'BuiltWith',
    description: 'Technology detection — deep tech stack analysis for any website',
    website: 'https://builtwith.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  bannerbear: {
    key: 'bannerbear',
    name: 'Bannerbear',
    description: 'Auto-generate images and videos via API using templates',
    website: 'https://www.bannerbear.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  pdfco: {
    key: 'pdfco',
    name: 'PDF.co',
    description: 'PDF generation, conversion, and manipulation API',
    website: 'https://pdf.co',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  resend: {
    key: 'resend',
    name: 'Resend',
    description: 'Modern email API for developers — transactional email sending',
    website: 'https://resend.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  sendgrid: {
    key: 'sendgrid',
    name: 'SendGrid',
    description: 'Email delivery API — transactional and marketing email at scale',
    website: 'https://sendgrid.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  mailgun: {
    key: 'mailgun',
    name: 'Mailgun',
    description: 'Email API for sending, receiving, and tracking email',
    website: 'https://www.mailgun.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  postmark: {
    key: 'postmark',
    name: 'Postmark',
    description: 'Transactional email API — fast, reliable email delivery',
    website: 'https://postmarkapp.com',
    authType: 'api_key',
    authLabel: 'Server API Token',
  },
  apollo: {
    key: 'apollo',
    name: 'Apollo.io',
    description: 'B2B sales intelligence — person enrichment, email finder, company data',
    website: 'https://www.apollo.io',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  rocketreach: {
    key: 'rocketreach',
    name: 'RocketReach',
    description: 'Email + phone finder — lookup contact info for professionals',
    website: 'https://rocketreach.co',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  fullcontact: {
    key: 'fullcontact',
    name: 'FullContact',
    description: 'Identity resolution — enrich person and company data from email or domain',
    website: 'https://www.fullcontact.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  icypeas: {
    key: 'icypeas',
    name: 'Icypeas',
    description: 'Email finder + verifier — find professional emails from name and domain',
    website: 'https://icypeas.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  skrapp: {
    key: 'skrapp',
    name: 'Skrapp.io',
    description: 'Email finder — find business emails from LinkedIn and company websites',
    website: 'https://skrapp.io',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  pagespeed: {
    key: 'pagespeed',
    name: 'PageSpeed Insights',
    description: 'Google PageSpeed API — website performance scoring and analysis (free)',
    website: 'https://developers.google.com/speed/docs/insights/v5/get-started',
    authType: 'api_key',
    authLabel: 'Google API Key',
  },
  virustotal: {
    key: 'virustotal',
    name: 'VirusTotal',
    description: 'URL + file scanning — check domains and URLs for malware and threats',
    website: 'https://www.virustotal.com',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  google_slides: {
    key: 'google_slides',
    name: 'Google Slides',
    description: 'Create personalized presentations at scale',
    website: 'https://slides.google.com',
    logo: '/integrations/google-slides.svg',
    authType: 'oauth',
    authLabel: 'Google Account',
    oauthScopes: [
      'https://www.googleapis.com/auth/presentations',
      'https://www.googleapis.com/auth/drive.file',
    ],
  },
  google_sheets: {
    key: 'google_sheets',
    name: 'Google Sheets',
    description: 'Read and write data to Google Sheets spreadsheets',
    website: 'https://sheets.google.com',
    logo: '/integrations/google-sheets.svg',
    authType: 'oauth',
    authLabel: 'Google Account',
    oauthScopes: [
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/drive.file',
    ],
  },
  gmail: {
    key: 'gmail',
    name: 'Gmail',
    description: 'Send personalized emails from your Gmail account',
    website: 'https://gmail.com',
    logo: '/integrations/gmail.svg',
    authType: 'oauth',
    authLabel: 'Google Account',
    oauthScopes: [
      'https://www.googleapis.com/auth/gmail.send',
    ],
  },
  hubspot: {
    key: 'hubspot',
    name: 'HubSpot',
    description: 'CRM platform — sync contacts, companies, and deals',
    website: 'https://hubspot.com',
    logo: '/integrations/hubspot.svg',
    authType: 'oauth',
    authLabel: 'HubSpot Account',
    oauthScopes: [
      'crm.objects.contacts.read',
      'crm.objects.contacts.write',
      'crm.objects.companies.read',
    ],
  },
  slack: {
    key: 'slack',
    name: 'Slack',
    description: 'Send messages and notifications to Slack channels',
    website: 'https://slack.com',
    logo: '/integrations/slack.svg',
    authType: 'oauth',
    authLabel: 'Slack Workspace',
    oauthScopes: [
      'chat:write',
      'channels:read',
    ],
  },
};

// ============================================================================
// Integrations
// ============================================================================

export const INTEGRATIONS: IntegrationDefinition[] = [
  // Prospeo - Find Email
  {
    key: 'prospeo.find_email',
    providerKey: 'prospeo',
    actionKey: 'find_email',
    name: 'Find Email',
    description: 'Find a professional email address using full name and company domain',
    tags: ['email finder', 'email lookup', 'prospecting', 'enrichment', 'prospeo'],
    inputs: [
      {
        key: 'full_name',
        label: 'Full Name',
        description: 'The full name of the person',
        required: true,
        type: 'string',
        placeholder: 'e.g., John Doe',
      },
      {
        key: 'company',
        label: 'Company Domain',
        description: 'The company domain (e.g., google.com)',
        required: true,
        type: 'string',
        placeholder: 'e.g., google.com',
      },
    ],
    output: {
      primaryField: 'email',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'POST',
      url: 'https://api.prospeo.io/email-finder',
      authHeader: 'X-KEY',
    },
    rateLimit: {
      requestsPerSecond: 10,
    },
  },

  // Prospeo - Verify Email
  {
    key: 'prospeo.verify_email',
    providerKey: 'prospeo',
    actionKey: 'verify_email',
    name: 'Verify Email',
    description: 'Verify if an email address is valid and deliverable',
    tags: ['email verification', 'email validation', 'deliverability', 'prospeo'],
    inputs: [
      {
        key: 'email',
        label: 'Email Address',
        description: 'The email address to verify',
        required: true,
        type: 'email',
        placeholder: 'e.g., john@google.com',
      },
    ],
    output: {
      primaryField: 'is_valid',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'POST',
      url: 'https://api.prospeo.io/email-verifier',
      authHeader: 'X-KEY',
    },
    rateLimit: {
      requestsPerSecond: 10,
    },
  },

  // Prospeo - Domain Search
  {
    key: 'prospeo.domain_search',
    providerKey: 'prospeo',
    actionKey: 'domain_search',
    name: 'Domain Search',
    description: 'Find all email addresses associated with a company domain',
    tags: ['domain search', 'company emails', 'bulk email', 'prospeo'],
    inputs: [
      {
        key: 'domain',
        label: 'Company Domain',
        description: 'The company domain to search',
        required: true,
        type: 'string',
        placeholder: 'e.g., google.com',
      },
    ],
    output: {
      primaryField: 'emails',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'POST',
      url: 'https://api.prospeo.io/domain-search',
      authHeader: 'X-KEY',
    },
    rateLimit: {
      requestsPerSecond: 5,
    },
  },

  // Prospeo - LinkedIn Email Finder
  {
    key: 'prospeo.linkedin_email',
    providerKey: 'prospeo',
    actionKey: 'linkedin_email',
    name: 'LinkedIn Email Finder',
    description: 'Find email address from a LinkedIn profile URL',
    tags: ['linkedin', 'email finder', 'social', 'prospeo'],
    inputs: [
      {
        key: 'linkedin_url',
        label: 'LinkedIn URL',
        description: 'The LinkedIn profile URL',
        required: true,
        type: 'url',
        placeholder: 'e.g., https://linkedin.com/in/johndoe',
      },
    ],
    output: {
      primaryField: 'email',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'POST',
      url: 'https://api.prospeo.io/linkedin-email-finder',
      authHeader: 'X-KEY',
    },
    rateLimit: {
      requestsPerSecond: 5,
    },
  },

  // ============================================================================
  // ZeroBounce Integrations
  // ============================================================================

  // ZeroBounce - Validate Email
  {
    key: 'zerobounce.validate_email',
    providerKey: 'zerobounce',
    actionKey: 'validate_email',
    name: 'Validate Email',
    description: 'Validate an email address and get detailed deliverability information',
    tags: ['email validation', 'email verification', 'deliverability', 'zerobounce', 'bounce'],
    inputs: [
      {
        key: 'email',
        label: 'Email Address',
        description: 'The email address to validate',
        required: true,
        type: 'email',
        placeholder: 'e.g., john@example.com',
      },
    ],
    output: {
      primaryField: 'status',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://api.zerobounce.net/v2/validate',
      authHeader: 'api_key', // ZeroBounce uses query param auth
    },
    rateLimit: {
      requestsPerSecond: 8000, // 80,000 per 10 seconds
    },
  },

  // ============================================================================
  // Tomba Integrations
  // ============================================================================

  // Tomba - Domain Search
  {
    key: 'tomba.domain_search',
    providerKey: 'tomba',
    actionKey: 'domain_search',
    name: 'Domain Search',
    description: 'Find all email addresses associated with a company domain, including names, positions, and departments',
    tags: ['domain search', 'company emails', 'email finder', 'tomba', 'prospecting'],
    inputs: [
      {
        key: 'domain',
        label: 'Company Domain',
        description: 'The company domain to search (e.g., stripe.com)',
        required: true,
        type: 'string',
        placeholder: 'e.g., stripe.com',
      },
    ],
    output: {
      primaryField: 'data',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://api.tomba.io/v1/domain-search',
      authHeader: 'X-Tomba-Key',
    },
    rateLimit: {
      requestsPerMinute: 400,
    },
  },

  // Tomba - Email Finder
  {
    key: 'tomba.email_finder',
    providerKey: 'tomba',
    actionKey: 'email_finder',
    name: 'Find Email',
    description: 'Find a professional email address using a full name and company domain',
    tags: ['email finder', 'email lookup', 'prospecting', 'enrichment', 'tomba'],
    inputs: [
      {
        key: 'full_name',
        label: 'Full Name',
        description: 'The full name of the person',
        required: true,
        type: 'string',
        placeholder: 'e.g., John Doe',
      },
      {
        key: 'domain',
        label: 'Company Domain',
        description: 'The company domain (e.g., google.com)',
        required: true,
        type: 'string',
        placeholder: 'e.g., google.com',
      },
    ],
    output: {
      primaryField: 'email',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://api.tomba.io/v1/email-finder',
      authHeader: 'X-Tomba-Key',
    },
    rateLimit: {
      requestsPerMinute: 400,
    },
  },

  // Tomba - Email Verifier
  {
    key: 'tomba.verify_email',
    providerKey: 'tomba',
    actionKey: 'verify_email',
    name: 'Verify Email',
    description: 'Verify if an email address is valid and deliverable with detailed SMTP and MX checks',
    tags: ['email verification', 'email validation', 'deliverability', 'tomba'],
    inputs: [
      {
        key: 'email',
        label: 'Email Address',
        description: 'The email address to verify',
        required: true,
        type: 'email',
        placeholder: 'e.g., john@example.com',
      },
    ],
    output: {
      primaryField: 'result',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://api.tomba.io/v1/email-verifier',
      authHeader: 'X-Tomba-Key',
    },
    rateLimit: {
      requestsPerMinute: 400,
    },
  },

  // Tomba - Author Finder
  {
    key: 'tomba.author_finder',
    providerKey: 'tomba',
    actionKey: 'author_finder',
    name: 'Author Finder',
    description: 'Find the email address of a blog post or article author from its URL',
    tags: ['author finder', 'blog', 'content', 'email finder', 'tomba'],
    inputs: [
      {
        key: 'url',
        label: 'Article URL',
        description: 'The URL of the blog post or article',
        required: true,
        type: 'url',
        placeholder: 'e.g., https://blog.example.com/my-article',
      },
    ],
    output: {
      primaryField: 'email',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://api.tomba.io/v1/author-finder',
      authHeader: 'X-Tomba-Key',
    },
    rateLimit: {
      requestsPerMinute: 400,
    },
  },

  // Tomba - LinkedIn Finder
  {
    key: 'tomba.linkedin_finder',
    providerKey: 'tomba',
    actionKey: 'linkedin_finder',
    name: 'LinkedIn Email Finder',
    description: 'Find the email address associated with a LinkedIn profile URL',
    tags: ['linkedin', 'email finder', 'social', 'tomba', 'prospecting'],
    inputs: [
      {
        key: 'url',
        label: 'LinkedIn URL',
        description: 'The LinkedIn profile URL',
        required: true,
        type: 'url',
        placeholder: 'e.g., https://linkedin.com/in/johndoe',
      },
    ],
    output: {
      primaryField: 'email',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://api.tomba.io/v1/linkedin',
      authHeader: 'X-Tomba-Key',
    },
    rateLimit: {
      requestsPerMinute: 400,
    },
  },

  // Tomba - Email Enrichment
  {
    key: 'tomba.enrich',
    providerKey: 'tomba',
    actionKey: 'enrich',
    name: 'Email Enrichment',
    description: 'Look up person and company data based on an email address',
    tags: ['email enrichment', 'person data', 'company data', 'tomba', 'enrichment'],
    inputs: [
      {
        key: 'email',
        label: 'Email Address',
        description: 'The email address to enrich',
        required: true,
        type: 'email',
        placeholder: 'e.g., john@example.com',
      },
    ],
    output: {
      primaryField: 'data',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://api.tomba.io/v1/enrich',
      authHeader: 'X-Tomba-Key',
    },
    rateLimit: {
      requestsPerMinute: 400,
    },
  },

  // Tomba - Phone Finder
  {
    key: 'tomba.phone_finder',
    providerKey: 'tomba',
    actionKey: 'phone_finder',
    name: 'Phone Finder',
    description: 'Find the phone number associated with an email address',
    tags: ['phone finder', 'phone number', 'contact', 'tomba', 'enrichment'],
    inputs: [
      {
        key: 'email',
        label: 'Email Address',
        description: 'The email address to find the phone number for',
        required: true,
        type: 'email',
        placeholder: 'e.g., john@example.com',
      },
    ],
    output: {
      primaryField: 'local_format',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://api.tomba.io/v1/phone-finder',
      authHeader: 'X-Tomba-Key',
    },
    rateLimit: {
      requestsPerMinute: 400,
    },
  },

  // ============================================================================
  // CompanyEnrich Integrations
  // ============================================================================

  // CompanyEnrich - Enrich Company
  {
    key: 'companyenrich.enrich_company',
    providerKey: 'companyenrich',
    actionKey: 'enrich_company',
    name: 'Enrich Company',
    description: 'Enrich a company profile using its domain name. Returns industry, employee count, revenue, location, socials, funding, and more.',
    tags: ['company enrichment', 'domain lookup', 'company data', 'firmographics', 'companyenrich', 'enrichment'],
    inputs: [
      {
        key: 'domain',
        label: 'Company Domain',
        description: 'The company domain to enrich (e.g., google.com)',
        required: true,
        type: 'string',
        placeholder: 'e.g., google.com',
      },
    ],
    output: {
      primaryField: 'name',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://api.companyenrich.com/companies/enrich',
      authHeader: 'Authorization',
    },
    rateLimit: {
      requestsPerMinute: 400,
    },
    creditCost: 1,
  },

  // CompanyEnrich - People Search
  {
    key: 'companyenrich.people_search',
    providerKey: 'companyenrich',
    actionKey: 'people_search',
    name: 'People Search',
    description: 'Search for professionals at a company by job title, seniority, and department. Returns name, position, LinkedIn, and more.',
    tags: ['people search', 'contact finder', 'lead generation', 'prospecting', 'companyenrich', 'people'],
    inputs: [
      {
        key: 'domain',
        label: 'Company Domain',
        description: 'The company domain to find people for (e.g., google.com)',
        required: true,
        type: 'string',
        placeholder: 'e.g., google.com',
      },
      {
        key: 'position_query',
        label: 'Job Title',
        description: 'Search query for job title/position (e.g., CEO, Marketing Manager)',
        required: false,
        type: 'string',
        placeholder: 'e.g., Marketing Manager',
      },
    ],
    output: {
      primaryField: 'items',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'POST',
      url: 'https://api.companyenrich.com/people/search',
      authHeader: 'Authorization',
    },
    rateLimit: {
      requestsPerMinute: 400,
    },
    creditCost: 2,
  },

  // CompanyEnrich - Similar Companies
  {
    key: 'companyenrich.similar_companies',
    providerKey: 'companyenrich',
    actionKey: 'similar_companies',
    name: 'Similar Companies',
    description: 'Find companies similar to a given company based on shared attributes. Returns top 25 lookalike companies for free.',
    tags: ['similar companies', 'lookalike', 'competitors', 'company search', 'companyenrich', 'lead generation'],
    inputs: [
      {
        key: 'domain',
        label: 'Company Domain',
        description: 'The company domain to find similar companies for (e.g., google.com)',
        required: true,
        type: 'string',
        placeholder: 'e.g., google.com',
      },
    ],
    output: {
      primaryField: 'items',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'POST',
      url: 'https://api.companyenrich.com/companies/similar/preview',
      authHeader: 'Authorization',
    },
    rateLimit: {
      requestsPerMinute: 400,
    },
    creditCost: 0,
  },

  // ============================================================================
  // Google Slides Integrations
  // ============================================================================

  // Google Slides - Create Presentation
  {
    key: 'google_slides.create_presentation',
    providerKey: 'google_slides',
    actionKey: 'create_presentation',
    name: 'Create Presentation',
    description: 'Create a personalized Google Slides presentation from a template',
    tags: ['google slides', 'presentation', 'slides', 'deck', 'personalization', 'sales deck', 'google'],
    inputs: [
      {
        key: '_template_id',
        label: 'Template Presentation',
        description: 'Select a Google Slides template from your account',
        required: true,
        type: 'template_select',
        placeholder: 'Choose a template...',
      },
      {
        key: '_folder_id',
        label: 'Output Folder',
        description: 'Folder to save the new presentation (optional)',
        required: false,
        type: 'folder_select',
        placeholder: 'Choose a folder...',
      },
      {
        key: '_title',
        label: 'Presentation Title',
        description: 'Title for the new presentation (supports {{column}} references)',
        required: true,
        type: 'template_string',
        placeholder: '{{company_name}} - Sales Deck',
      },
    ],
    output: {
      primaryField: 'presentation_url',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'POST',
      url: 'google_slides_api', // Special marker for Google Slides API
      authHeader: 'oauth',
    },
    dynamicInputs: true, // Placeholders are extracted from template at runtime
  },

  // ============================================================================
  // TheCompaniesAPI Integrations
  // ============================================================================

  {
    key: 'thecompaniesapi.enrich_company',
    providerKey: 'thecompaniesapi',
    actionKey: 'enrich_company',
    name: 'Enrich Company',
    description: 'Get company data including tech stack, employee count, industry, and job postings from a domain',
    tags: ['company', 'enrichment', 'tech stack', 'jobs', 'thecompaniesapi'],
    inputs: [{ key: 'domain', label: 'Company Domain', description: 'The company domain to enrich', required: true, type: 'string', placeholder: 'e.g., stripe.com' }],
    output: { primaryField: 'name', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.thecompaniesapi.com/v1/companies', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // SimilarTech Integrations
  // ============================================================================

  {
    key: 'similartech.get_technologies',
    providerKey: 'similartech',
    actionKey: 'get_technologies',
    name: 'Get Technologies',
    description: 'Detect all technologies used by a website — analytics, CMS, frameworks, advertising, hosting',
    tags: ['technology', 'tech stack', 'similartech', 'tracking', 'analytics'],
    inputs: [{ key: 'domain', label: 'Website Domain', description: 'The domain to analyze', required: true, type: 'string', placeholder: 'e.g., shopify.com' }],
    output: { primaryField: 'technologies', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.similartech.com/v1/site/', authHeader: 'x-api-key' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  // ============================================================================
  // Diffbot Integrations
  // ============================================================================

  {
    key: 'diffbot.enhance_company',
    providerKey: 'diffbot',
    actionKey: 'enhance_company',
    name: 'Enhance Company',
    description: 'Get comprehensive company data from Diffbot\'s Knowledge Graph — revenue, employees, location, industry',
    tags: ['company', 'knowledge graph', 'enrichment', 'diffbot', 'revenue', 'employees'],
    inputs: [{ key: 'domain', label: 'Company Domain', description: 'The company domain to look up', required: true, type: 'string', placeholder: 'e.g., stripe.com' }],
    output: { primaryField: 'name', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://kg.diffbot.com/kg/v3/enhance', authHeader: 'token' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  {
    key: 'diffbot.extract_article',
    providerKey: 'diffbot',
    actionKey: 'extract_article',
    name: 'Extract Article',
    description: 'Extract structured data from any article/news URL — title, author, date, text, images',
    tags: ['article', 'news', 'extraction', 'diffbot', 'web scraping', 'content'],
    inputs: [{ key: 'url', label: 'Article URL', description: 'The URL of the article to extract', required: true, type: 'url', placeholder: 'e.g., https://techcrunch.com/...' }],
    output: { primaryField: 'title', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.diffbot.com/v3/article', authHeader: 'token' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // IPQualityScore Integrations
  // ============================================================================

  {
    key: 'ipqualityscore.phone_fraud_score',
    providerKey: 'ipqualityscore',
    actionKey: 'phone_fraud_score',
    name: 'Phone Fraud Score',
    description: 'Get fraud risk score for a phone number — detect VOIP, prepaid, and high-risk numbers',
    tags: ['phone', 'fraud', 'risk', 'VOIP', 'ipqualityscore', 'security'],
    inputs: [{ key: 'phone', label: 'Phone Number', description: 'The phone number to score', required: true, type: 'string', placeholder: 'e.g., 18007132618' }],
    output: { primaryField: 'fraud_score', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://ipqualityscore.com/api/json/phone/', authHeader: 'api_key_in_url' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  {
    key: 'ipqualityscore.email_fraud_score',
    providerKey: 'ipqualityscore',
    actionKey: 'email_fraud_score',
    name: 'Email Fraud Score',
    description: 'Get fraud risk score for an email — detect disposable, leaked, spam trap, and high-risk emails',
    tags: ['email', 'fraud', 'risk', 'spam', 'ipqualityscore', 'security'],
    inputs: [{ key: 'email', label: 'Email Address', description: 'The email to score', required: true, type: 'string', placeholder: 'e.g., john@example.com' }],
    output: { primaryField: 'fraud_score', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://ipqualityscore.com/api/json/email/', authHeader: 'api_key_in_url' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // Sendspark Integrations
  // ============================================================================

  {
    key: 'sendspark.create_video',
    providerKey: 'sendspark',
    actionKey: 'create_video',
    name: 'Create Personalized Video',
    description: 'Generate a personalized outreach video with the prospect\'s name and company embedded',
    tags: ['video', 'personalization', 'outreach', 'sendspark', 'sales'],
    inputs: [
      { key: 'first_name', label: 'First Name', description: 'Prospect\'s first name', required: true, type: 'string', placeholder: 'e.g., John' },
      { key: 'company_name', label: 'Company Name', description: 'Prospect\'s company', required: false, type: 'string', placeholder: 'e.g., Acme Corp' },
      { key: 'template_id', label: 'Video Template ID', description: 'Your Sendspark video template ID', required: true, type: 'string', placeholder: 'e.g., tmpl_abc123' },
    ],
    output: { primaryField: 'video_url', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.sendspark.com/v1/videos/personalize', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  // ============================================================================
  // ScrapingBee Integrations
  // ============================================================================

  {
    key: 'scrapingbee.scrape_url',
    providerKey: 'scrapingbee',
    actionKey: 'scrape_url',
    name: 'Scrape URL',
    description: 'Scrape any webpage with JavaScript rendering — get HTML, text, or screenshots',
    tags: ['scraping', 'web', 'HTML', 'scrapingbee', 'extraction', 'JS rendering'],
    inputs: [{ key: 'url', label: 'URL to Scrape', description: 'The full URL of the page to scrape', required: true, type: 'url', placeholder: 'e.g., https://example.com/pricing' }],
    output: { primaryField: 'body', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://app.scrapingbee.com/api/v1/', authHeader: 'api_key' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // Apify Integrations
  // ============================================================================

  {
    key: 'apify.google_maps_scraper',
    providerKey: 'apify',
    actionKey: 'google_maps_scraper',
    name: 'Google Maps Scraper',
    description: 'Scrape Google Maps results — business name, address, phone, rating, reviews',
    tags: ['google maps', 'scraping', 'local business', 'apify', 'reviews', 'address'],
    inputs: [{ key: 'search_query', label: 'Search Query', description: 'What to search on Google Maps', required: true, type: 'string', placeholder: 'e.g., restaurants in San Francisco' }],
    output: { primaryField: 'results', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.apify.com/v2/acts/nwua9Gu5YrADL7ZDj/runs', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 1 },
    creditCost: 5,
  },

  // ============================================================================
  // ScrapingDog Integrations
  // ============================================================================

  {
    key: 'scrapingdog.scrape_url',
    providerKey: 'scrapingdog',
    actionKey: 'scrape_url',
    name: 'Scrape URL',
    description: 'Scrape any webpage — supports JavaScript rendering and residential proxies',
    tags: ['scraping', 'web', 'scrapingdog', 'proxy', 'extraction'],
    inputs: [{ key: 'url', label: 'URL to Scrape', description: 'The full URL of the page to scrape', required: true, type: 'url', placeholder: 'e.g., https://example.com' }],
    output: { primaryField: 'body', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.scrapingdog.com/scrape', authHeader: 'api_key' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  {
    key: 'scrapingdog.google_search',
    providerKey: 'scrapingdog',
    actionKey: 'google_search',
    name: 'Google Search',
    description: 'Get structured Google search results (SERP) for any query',
    tags: ['google', 'search', 'SERP', 'scrapingdog'],
    inputs: [{ key: 'query', label: 'Search Query', description: 'The Google search query', required: true, type: 'string', placeholder: 'e.g., best CRM software 2025' }],
    output: { primaryField: 'results', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.scrapingdog.com/google', authHeader: 'api_key' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // MailReach Integrations
  // ============================================================================

  {
    key: 'mailreach.check_deliverability',
    providerKey: 'mailreach',
    actionKey: 'check_deliverability',
    name: 'Check Email Deliverability',
    description: 'Test if an email will land in inbox, spam, or get blocked — with placement score',
    tags: ['email', 'deliverability', 'inbox', 'spam', 'mailreach'],
    inputs: [{ key: 'email', label: 'Email Address', description: 'The email address to test deliverability for', required: true, type: 'string', placeholder: 'e.g., john@acme.com' }],
    output: { primaryField: 'score', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.mailreach.co/api/v1/email/check', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  // ============================================================================
  // Clearout Integrations
  // ============================================================================

  {
    key: 'clearout.verify_email',
    providerKey: 'clearout',
    actionKey: 'verify_email',
    name: 'Verify Email',
    description: 'Verify an email address with catch-all detection, role-based check, and risk assessment',
    tags: ['email', 'verification', 'catch-all', 'clearout', 'risk'],
    inputs: [{ key: 'email', label: 'Email Address', description: 'The email address to verify', required: true, type: 'string', placeholder: 'e.g., john@acme.com' }],
    output: { primaryField: 'status', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.clearout.io/v2/email_verify/instant', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // Emailrep.io Integrations
  // ============================================================================

  {
    key: 'emailrep.check_reputation',
    providerKey: 'emailrep',
    actionKey: 'check_reputation',
    name: 'Check Email Reputation',
    description: 'Get reputation and risk score for an email — suspicious activity, data breaches, spam reports',
    tags: ['email', 'reputation', 'risk', 'spam', 'emailrep', 'breach'],
    inputs: [{ key: 'email', label: 'Email Address', description: 'The email address to check reputation for', required: true, type: 'string', placeholder: 'e.g., john@acme.com' }],
    output: { primaryField: 'reputation', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://emailrep.io/', authHeader: 'Key' },
    rateLimit: { requestsPerSecond: 1 },
  },

  // ============================================================================
  // Enrow Integrations
  // ============================================================================

  {
    key: 'enrow.find_email',
    providerKey: 'enrow',
    actionKey: 'find_email',
    name: 'Find Email',
    description: 'Find a professional email address with high accuracy using name and company',
    tags: ['email finder', 'prospecting', 'enrow', 'B2B'],
    inputs: [
      { key: 'first_name', label: 'First Name', description: 'Person\'s first name', required: true, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Person\'s last name', required: true, type: 'string', placeholder: 'e.g., Doe' },
      { key: 'domain', label: 'Company Domain', description: 'The company domain', required: true, type: 'string', placeholder: 'e.g., acme.com' },
    ],
    output: { primaryField: 'email', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.enrow.io/v1/find-email', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  // ============================================================================
  // FindyMail Integrations
  // ============================================================================

  {
    key: 'findymail.find_email',
    providerKey: 'findymail',
    actionKey: 'find_email',
    name: 'Find Email',
    description: 'Find and verify a professional email address from name and company domain',
    tags: ['email finder', 'verification', 'findymail', 'prospecting', 'B2B'],
    inputs: [
      { key: 'first_name', label: 'First Name', description: 'Person\'s first name', required: true, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Person\'s last name', required: true, type: 'string', placeholder: 'e.g., Doe' },
      { key: 'domain', label: 'Company Domain', description: 'The company domain', required: true, type: 'string', placeholder: 'e.g., acme.com' },
    ],
    output: { primaryField: 'email', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://app.findymail.com/api/search/name', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  // ============================================================================
  // Dropcontact Integrations
  // ============================================================================

  {
    key: 'dropcontact.enrich_contact',
    providerKey: 'dropcontact',
    actionKey: 'enrich_contact',
    name: 'Enrich Contact',
    description: 'GDPR-compliant B2B enrichment — find email, phone, company data in real-time (no database)',
    tags: ['enrichment', 'GDPR', 'email', 'phone', 'dropcontact', 'B2B', 'compliant'],
    inputs: [
      { key: 'first_name', label: 'First Name', description: 'Person\'s first name', required: true, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Person\'s last name', required: true, type: 'string', placeholder: 'e.g., Doe' },
      { key: 'company', label: 'Company Name', description: 'The company name', required: true, type: 'string', placeholder: 'e.g., Google' },
    ],
    output: { primaryField: 'email', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.dropcontact.io/batch', authHeader: 'X-Access-Token' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  // ============================================================================
  // Hunter Integrations
  // ============================================================================

  {
    key: 'hunter.find_email',
    providerKey: 'hunter',
    actionKey: 'find_email',
    name: 'Find Email',
    description: 'Find the email address of any professional using their name and company domain',
    tags: ['email finder', 'hunter', 'prospecting', 'B2B'],
    inputs: [
      { key: 'first_name', label: 'First Name', description: 'Person\'s first name', required: true, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Person\'s last name', required: true, type: 'string', placeholder: 'e.g., Doe' },
      { key: 'domain', label: 'Company Domain', description: 'The company domain', required: true, type: 'string', placeholder: 'e.g., acme.com' },
    ],
    output: { primaryField: 'email', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.hunter.io/v2/email-finder', authHeader: 'api_key' },
    rateLimit: { requestsPerSecond: 10 },
    creditCost: 1,
  },

  {
    key: 'hunter.verify_email',
    providerKey: 'hunter',
    actionKey: 'verify_email',
    name: 'Verify Email',
    description: 'Verify if an email address is valid and deliverable',
    tags: ['email verification', 'hunter', 'validation'],
    inputs: [{ key: 'email', label: 'Email Address', description: 'The email to verify', required: true, type: 'string', placeholder: 'e.g., john@acme.com' }],
    output: { primaryField: 'result', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.hunter.io/v2/email-verifier', authHeader: 'api_key' },
    rateLimit: { requestsPerSecond: 10 },
    creditCost: 1,
  },

  {
    key: 'hunter.domain_search',
    providerKey: 'hunter',
    actionKey: 'domain_search',
    name: 'Domain Search',
    description: 'Find all email addresses associated with a company domain',
    tags: ['domain search', 'hunter', 'email finder', 'company'],
    inputs: [{ key: 'domain', label: 'Company Domain', description: 'The domain to search', required: true, type: 'string', placeholder: 'e.g., stripe.com' }],
    output: { primaryField: 'emails', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.hunter.io/v2/domain-search', authHeader: 'api_key' },
    rateLimit: { requestsPerSecond: 10 },
    creditCost: 1,
  },

  // ============================================================================
  // Snov.io Integrations
  // ============================================================================

  {
    key: 'snov.find_email',
    providerKey: 'snov',
    actionKey: 'find_email',
    name: 'Find Email',
    description: 'Find a professional email address by name and domain',
    tags: ['email finder', 'snov', 'prospecting'],
    inputs: [
      { key: 'first_name', label: 'First Name', description: 'Person\'s first name', required: true, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Person\'s last name', required: true, type: 'string', placeholder: 'e.g., Doe' },
      { key: 'domain', label: 'Company Domain', description: 'The company domain', required: true, type: 'string', placeholder: 'e.g., acme.com' },
    ],
    output: { primaryField: 'email', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.snov.io/v1/get-emails-from-names', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  {
    key: 'snov.verify_email',
    providerKey: 'snov',
    actionKey: 'verify_email',
    name: 'Verify Email',
    description: 'Check if an email address is valid and deliverable',
    tags: ['email verification', 'snov', 'validation'],
    inputs: [{ key: 'email', label: 'Email Address', description: 'The email to verify', required: true, type: 'string', placeholder: 'e.g., john@acme.com' }],
    output: { primaryField: 'result', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.snov.io/v1/get-emails-verification-status', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  {
    key: 'snov.get_prospects_by_domain',
    providerKey: 'snov',
    actionKey: 'get_prospects_by_domain',
    name: 'Get Prospects by Domain',
    description: 'Find all prospects associated with a company domain',
    tags: ['domain search', 'snov', 'prospecting', 'company'],
    inputs: [{ key: 'domain', label: 'Company Domain', description: 'The domain to search', required: true, type: 'string', placeholder: 'e.g., stripe.com' }],
    output: { primaryField: 'emails', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.snov.io/v2/domain-emails-with-info', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // VoilaNorbert Integrations
  // ============================================================================

  {
    key: 'voilanorbert.find_email',
    providerKey: 'voilanorbert',
    actionKey: 'find_email',
    name: 'Find Email',
    description: 'Find a professional email with confidence scoring',
    tags: ['email finder', 'voilanorbert', 'prospecting'],
    inputs: [
      { key: 'name', label: 'Full Name', description: 'Person\'s full name', required: true, type: 'string', placeholder: 'e.g., John Doe' },
      { key: 'domain', label: 'Company Domain', description: 'The company domain', required: true, type: 'string', placeholder: 'e.g., acme.com' },
    ],
    output: { primaryField: 'email', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.voilanorbert.com/2018-01-08/search/new', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  {
    key: 'voilanorbert.verify_email',
    providerKey: 'voilanorbert',
    actionKey: 'verify_email',
    name: 'Verify Email',
    description: 'Verify an email address for deliverability',
    tags: ['email verification', 'voilanorbert', 'validation'],
    inputs: [{ key: 'email', label: 'Email Address', description: 'The email to verify', required: true, type: 'string', placeholder: 'e.g., john@acme.com' }],
    output: { primaryField: 'result', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.voilanorbert.com/2018-01-08/verify/new', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  // ============================================================================
  // Anymail Finder Integrations
  // ============================================================================

  {
    key: 'anymailfinder.find_email',
    providerKey: 'anymailfinder',
    actionKey: 'find_email',
    name: 'Find Email',
    description: 'Find a professional email — only charges for verified results',
    tags: ['email finder', 'anymailfinder', 'prospecting', 'pay-per-result'],
    inputs: [
      { key: 'full_name', label: 'Full Name', description: 'Person\'s full name', required: true, type: 'string', placeholder: 'e.g., John Doe' },
      { key: 'domain', label: 'Company Domain', description: 'The company domain', required: true, type: 'string', placeholder: 'e.g., acme.com' },
    ],
    output: { primaryField: 'email', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.anymailfinder.com/v5.0/search/person.json', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  // ============================================================================
  // GetProspect Integrations
  // ============================================================================

  {
    key: 'getprospect.find_email',
    providerKey: 'getprospect',
    actionKey: 'find_email',
    name: 'Find Email',
    description: 'Find a professional email using name and company domain',
    tags: ['email finder', 'getprospect', 'prospecting', 'LinkedIn'],
    inputs: [
      { key: 'first_name', label: 'First Name', description: 'Person\'s first name', required: true, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Person\'s last name', required: true, type: 'string', placeholder: 'e.g., Doe' },
      { key: 'domain', label: 'Company Domain', description: 'The company domain', required: true, type: 'string', placeholder: 'e.g., acme.com' },
    ],
    output: { primaryField: 'email', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.getprospect.com/public/v1/email/find', authHeader: 'apiKey' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  // ============================================================================
  // LeadMagic Integrations
  // ============================================================================

  {
    key: 'leadmagic.enrich_email',
    providerKey: 'leadmagic',
    actionKey: 'enrich_email',
    name: 'Enrich Email',
    description: 'Waterfall email enrichment — tries multiple data sources to find the best email',
    tags: ['email finder', 'waterfall', 'leadmagic', 'enrichment'],
    inputs: [
      { key: 'first_name', label: 'First Name', description: 'Person\'s first name', required: true, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Person\'s last name', required: true, type: 'string', placeholder: 'e.g., Doe' },
      { key: 'domain', label: 'Company Domain', description: 'The company domain', required: true, type: 'string', placeholder: 'e.g., acme.com' },
    ],
    output: { primaryField: 'email', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.leadmagic.io/email-finder', authHeader: 'X-API-Key' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  {
    key: 'leadmagic.enrich_phone',
    providerKey: 'leadmagic',
    actionKey: 'enrich_phone',
    name: 'Enrich Phone',
    description: 'Waterfall phone enrichment — find mobile and direct phone numbers',
    tags: ['phone finder', 'waterfall', 'leadmagic', 'enrichment', 'mobile'],
    inputs: [
      { key: 'first_name', label: 'First Name', description: 'Person\'s first name', required: true, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Person\'s last name', required: true, type: 'string', placeholder: 'e.g., Doe' },
      { key: 'domain', label: 'Company Domain', description: 'The company domain', required: true, type: 'string', placeholder: 'e.g., acme.com' },
    ],
    output: { primaryField: 'phone', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.leadmagic.io/phone-finder', authHeader: 'X-API-Key' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // Kaspr Integrations
  // ============================================================================

  {
    key: 'kaspr.find_email',
    providerKey: 'kaspr',
    actionKey: 'find_email',
    name: 'Find Email',
    description: 'Find a professional email from LinkedIn profile data',
    tags: ['email finder', 'kaspr', 'LinkedIn', 'prospecting'],
    inputs: [
      { key: 'first_name', label: 'First Name', description: 'Person\'s first name', required: true, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Person\'s last name', required: true, type: 'string', placeholder: 'e.g., Doe' },
      { key: 'domain', label: 'Company Domain', description: 'The company domain', required: true, type: 'string', placeholder: 'e.g., acme.com' },
    ],
    output: { primaryField: 'email', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.kaspr.io/v1/email-finder', authHeader: 'X-API-Key' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  {
    key: 'kaspr.find_phone',
    providerKey: 'kaspr',
    actionKey: 'find_phone',
    name: 'Find Phone',
    description: 'Find a direct or mobile phone number from LinkedIn profile data',
    tags: ['phone finder', 'kaspr', 'LinkedIn', 'mobile'],
    inputs: [
      { key: 'first_name', label: 'First Name', description: 'Person\'s first name', required: true, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Person\'s last name', required: true, type: 'string', placeholder: 'e.g., Doe' },
      { key: 'domain', label: 'Company Domain', description: 'The company domain', required: true, type: 'string', placeholder: 'e.g., acme.com' },
    ],
    output: { primaryField: 'phone', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.kaspr.io/v1/phone-finder', authHeader: 'X-API-Key' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  // ============================================================================
  // Lusha Integrations
  // ============================================================================

  {
    key: 'lusha.find_contact',
    providerKey: 'lusha',
    actionKey: 'find_contact',
    name: 'Find Contact',
    description: 'Find email and phone number for a professional contact',
    tags: ['contact finder', 'lusha', 'email', 'phone', 'B2B'],
    inputs: [
      { key: 'first_name', label: 'First Name', description: 'Person\'s first name', required: true, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Person\'s last name', required: true, type: 'string', placeholder: 'e.g., Doe' },
      { key: 'company', label: 'Company Name', description: 'The company name', required: true, type: 'string', placeholder: 'e.g., Google' },
    ],
    output: { primaryField: 'email', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.lusha.com/person', authHeader: 'api_key' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  {
    key: 'lusha.enrich_company',
    providerKey: 'lusha',
    actionKey: 'enrich_company',
    name: 'Enrich Company',
    description: 'Get company data — revenue, employee count, industry, and technology stack',
    tags: ['company enrichment', 'lusha', 'firmographic', 'B2B'],
    inputs: [{ key: 'domain', label: 'Company Domain', description: 'The company domain', required: true, type: 'string', placeholder: 'e.g., stripe.com' }],
    output: { primaryField: 'company_name', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.lusha.com/company', authHeader: 'api_key' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // SecurityTrails Integrations
  // ============================================================================

  {
    key: 'securitytrails.whois_lookup',
    providerKey: 'securitytrails',
    actionKey: 'whois_lookup',
    name: 'WHOIS Lookup',
    description: 'Get WHOIS registration data for a domain — registrar, creation date, expiry, nameservers',
    tags: ['WHOIS', 'domain', 'securitytrails', 'registrar', 'DNS'],
    inputs: [{ key: 'domain', label: 'Domain', description: 'The domain to look up', required: true, type: 'string', placeholder: 'e.g., example.com' }],
    output: { primaryField: 'current', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.securitytrails.com/v1/domain/', authHeader: 'APIKEY' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  {
    key: 'securitytrails.dns_lookup',
    providerKey: 'securitytrails',
    actionKey: 'dns_lookup',
    name: 'DNS Lookup',
    description: 'Get DNS records (A, MX, NS, TXT, CNAME) for a domain',
    tags: ['DNS', 'domain', 'securitytrails', 'records', 'MX'],
    inputs: [{ key: 'domain', label: 'Domain', description: 'The domain to look up DNS for', required: true, type: 'string', placeholder: 'e.g., example.com' }],
    output: { primaryField: 'current_dns', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.securitytrails.com/v1/domain/', authHeader: 'APIKEY' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  {
    key: 'securitytrails.list_subdomains',
    providerKey: 'securitytrails',
    actionKey: 'list_subdomains',
    name: 'List Subdomains',
    description: 'Discover all subdomains of a domain — find hidden services and infrastructure',
    tags: ['subdomains', 'domain', 'securitytrails', 'discovery', 'infrastructure'],
    inputs: [{ key: 'domain', label: 'Domain', description: 'The domain to discover subdomains for', required: true, type: 'string', placeholder: 'e.g., example.com' }],
    output: { primaryField: 'subdomains', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.securitytrails.com/v1/domain/', authHeader: 'APIKEY' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  // ============================================================================
  // WhoisXML API Integrations
  // ============================================================================

  {
    key: 'whoisxmlapi.whois_lookup',
    providerKey: 'whoisxmlapi',
    actionKey: 'whois_lookup',
    name: 'WHOIS Lookup',
    description: 'Get WHOIS data for a domain — registrant, dates, nameservers, status',
    tags: ['WHOIS', 'domain', 'whoisxmlapi', 'registrant'],
    inputs: [{ key: 'domain', label: 'Domain', description: 'The domain to look up', required: true, type: 'string', placeholder: 'e.g., example.com' }],
    output: { primaryField: 'WhoisRecord', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://www.whoisxmlapi.com/whoisserver/WhoisService', authHeader: 'apiKey' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  {
    key: 'whoisxmlapi.dns_lookup',
    providerKey: 'whoisxmlapi',
    actionKey: 'dns_lookup',
    name: 'DNS Lookup',
    description: 'Get DNS records for a domain via WhoisXML API',
    tags: ['DNS', 'domain', 'whoisxmlapi', 'records'],
    inputs: [
      { key: 'domain', label: 'Domain', description: 'The domain to look up DNS for', required: true, type: 'string', placeholder: 'e.g., example.com' },
      { key: 'type', label: 'Record Type', description: 'DNS record type (A, MX, NS, TXT, CNAME)', required: false, type: 'string', placeholder: 'e.g., A' },
    ],
    output: { primaryField: 'DNSData', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://www.whoisxmlapi.com/whoisserver/DNSService', authHeader: 'apiKey' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // DomainTools Integrations
  // ============================================================================

  {
    key: 'domaintools.whois_lookup',
    providerKey: 'domaintools',
    actionKey: 'whois_lookup',
    name: 'WHOIS Lookup',
    description: 'Get parsed WHOIS data with risk scoring and domain history',
    tags: ['WHOIS', 'domain', 'domaintools', 'risk', 'history'],
    inputs: [{ key: 'domain', label: 'Domain', description: 'The domain to look up', required: true, type: 'string', placeholder: 'e.g., example.com' }],
    output: { primaryField: 'response', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.domaintools.com/v1/', authHeader: 'api_key' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  // ============================================================================
  // Lob Integrations
  // ============================================================================

  {
    key: 'lob.validate_address',
    providerKey: 'lob',
    actionKey: 'validate_address',
    name: 'Validate Address',
    description: 'Verify and standardize a US or international mailing address',
    tags: ['address', 'validation', 'lob', 'mail', 'postal'],
    inputs: [
      { key: 'address_line1', label: 'Address Line 1', description: 'Street address', required: true, type: 'string', placeholder: 'e.g., 123 Main St' },
      { key: 'city', label: 'City', description: 'City name', required: true, type: 'string', placeholder: 'e.g., San Francisco' },
      { key: 'state', label: 'State', description: 'State or province', required: true, type: 'string', placeholder: 'e.g., CA' },
      { key: 'zip_code', label: 'ZIP Code', description: 'Postal code', required: true, type: 'string', placeholder: 'e.g., 94107' },
    ],
    output: { primaryField: 'deliverability', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.lob.com/v1/us_verifications', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  {
    key: 'lob.send_postcard',
    providerKey: 'lob',
    actionKey: 'send_postcard',
    name: 'Send Postcard',
    description: 'Send a physical postcard to an address via Lob — great for direct mail outreach',
    tags: ['postcard', 'direct mail', 'lob', 'physical', 'outreach'],
    inputs: [
      { key: 'to_name', label: 'Recipient Name', description: 'Full name of recipient', required: true, type: 'string', placeholder: 'e.g., John Doe' },
      { key: 'to_address', label: 'Recipient Address', description: 'Full mailing address', required: true, type: 'string', placeholder: 'e.g., 123 Main St, SF, CA 94107' },
      { key: 'message', label: 'Message', description: 'Postcard message (back side)', required: true, type: 'string', placeholder: 'e.g., Thanks for your interest!' },
    ],
    output: { primaryField: 'id', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.lob.com/v1/postcards', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  // ============================================================================
  // PostGrid Integrations
  // ============================================================================

  {
    key: 'postgrid.validate_address',
    providerKey: 'postgrid',
    actionKey: 'validate_address',
    name: 'Validate Address',
    description: 'Verify and standardize a mailing address with PostGrid',
    tags: ['address', 'validation', 'postgrid', 'mail', 'postal'],
    inputs: [
      { key: 'address_line1', label: 'Address Line 1', description: 'Street address', required: true, type: 'string', placeholder: 'e.g., 123 Main St' },
      { key: 'city', label: 'City', description: 'City name', required: true, type: 'string', placeholder: 'e.g., Toronto' },
      { key: 'province_or_state', label: 'State/Province', description: 'State or province', required: true, type: 'string', placeholder: 'e.g., ON' },
      { key: 'postal_or_zip', label: 'Postal/ZIP Code', description: 'Postal or ZIP code', required: true, type: 'string', placeholder: 'e.g., M5V 3L9' },
      { key: 'country', label: 'Country', description: 'Country code', required: false, type: 'string', placeholder: 'e.g., CA or US' },
    ],
    output: { primaryField: 'status', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.postgrid.com/print-mail/v1/addver/verifications', authHeader: 'x-api-key' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  {
    key: 'postgrid.send_letter',
    providerKey: 'postgrid',
    actionKey: 'send_letter',
    name: 'Send Letter',
    description: 'Send a physical letter via PostGrid direct mail automation',
    tags: ['letter', 'direct mail', 'postgrid', 'physical', 'outreach'],
    inputs: [
      { key: 'to_name', label: 'Recipient Name', description: 'Full name of recipient', required: true, type: 'string', placeholder: 'e.g., John Doe' },
      { key: 'to_address', label: 'Recipient Address', description: 'Full mailing address', required: true, type: 'string', placeholder: 'e.g., 123 Main St, Toronto, ON' },
      { key: 'html_content', label: 'Letter Content (HTML)', description: 'HTML content of the letter', required: true, type: 'string', placeholder: '<html><body>Dear John...</body></html>' },
    ],
    output: { primaryField: 'id', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.postgrid.com/print-mail/v1/letters', authHeader: 'x-api-key' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  // ============================================================================
  // Smarty Integrations
  // ============================================================================

  {
    key: 'smarty.validate_address',
    providerKey: 'smarty',
    actionKey: 'validate_address',
    name: 'Validate Address',
    description: 'Validate and standardize a US street address with Smarty (SmartyStreets)',
    tags: ['address', 'validation', 'smarty', 'geocoding', 'US'],
    inputs: [
      { key: 'street', label: 'Street', description: 'Street address', required: true, type: 'string', placeholder: 'e.g., 123 Main St' },
      { key: 'city', label: 'City', description: 'City name', required: true, type: 'string', placeholder: 'e.g., San Francisco' },
      { key: 'state', label: 'State', description: 'State abbreviation', required: true, type: 'string', placeholder: 'e.g., CA' },
    ],
    output: { primaryField: 'delivery_line_1', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://us-street.api.smarty.com/street-address', authHeader: 'auth-token' },
    rateLimit: { requestsPerSecond: 10 },
    creditCost: 1,
  },

  {
    key: 'smarty.geocode_address',
    providerKey: 'smarty',
    actionKey: 'geocode_address',
    name: 'Geocode Address',
    description: 'Get latitude/longitude coordinates for an address',
    tags: ['geocoding', 'address', 'smarty', 'coordinates', 'lat/lng'],
    inputs: [
      { key: 'street', label: 'Street', description: 'Street address', required: true, type: 'string', placeholder: 'e.g., 123 Main St' },
      { key: 'city', label: 'City', description: 'City name', required: true, type: 'string', placeholder: 'e.g., San Francisco' },
      { key: 'state', label: 'State', description: 'State abbreviation', required: true, type: 'string', placeholder: 'e.g., CA' },
    ],
    output: { primaryField: 'metadata', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://us-street.api.smarty.com/street-address', authHeader: 'auth-token' },
    rateLimit: { requestsPerSecond: 10 },
    creditCost: 1,
  },

  // ============================================================================
  // Handwrytten Integrations
  // ============================================================================

  {
    key: 'handwrytten.send_handwritten_note',
    providerKey: 'handwrytten',
    actionKey: 'send_handwritten_note',
    name: 'Send Handwritten Note',
    description: 'Send a real handwritten note via robot pen — personal touch at scale for outreach',
    tags: ['handwritten', 'note', 'direct mail', 'personal', 'outreach', 'handwrytten'],
    inputs: [
      { key: 'recipient_name', label: 'Recipient Name', description: 'Full name of the recipient', required: true, type: 'string', placeholder: 'e.g., John Doe' },
      { key: 'recipient_address', label: 'Recipient Address', description: 'Full mailing address (street, city, state, zip)', required: true, type: 'string', placeholder: 'e.g., 123 Main St, San Francisco, CA 94107' },
      { key: 'message', label: 'Message', description: 'The handwritten message content', required: true, type: 'string', placeholder: 'e.g., Thanks for the meeting, John! Looking forward to connecting again.' },
      { key: 'card_id', label: 'Card Template ID', description: 'ID of the card template to use', required: false, type: 'string', placeholder: 'e.g., 12345' },
    ],
    output: { primaryField: 'order_id', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.handwrytten.com/v1/orders', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  // ============================================================================
  // Instantly Integrations
  // ============================================================================

  {
    key: 'instantly.add_lead_to_campaign',
    providerKey: 'instantly',
    actionKey: 'add_lead_to_campaign',
    name: 'Add Lead to Campaign',
    description: 'Push a lead into an Instantly cold email campaign',
    tags: ['outreach', 'cold email', 'instantly', 'campaign', 'lead'],
    inputs: [
      { key: 'campaign_id', label: 'Campaign ID', description: 'The Instantly campaign ID to add the lead to', required: true, type: 'string', placeholder: 'e.g., abc123' },
      { key: 'email', label: 'Lead Email', description: 'Email address of the lead', required: true, type: 'email', placeholder: 'e.g., john@acme.com' },
      { key: 'first_name', label: 'First Name', description: 'Lead\'s first name', required: false, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Lead\'s last name', required: false, type: 'string', placeholder: 'e.g., Doe' },
      { key: 'company_name', label: 'Company', description: 'Lead\'s company name', required: false, type: 'string', placeholder: 'e.g., Acme Inc' },
    ],
    output: { primaryField: 'status', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.instantly.ai/api/v1/lead/add', authHeader: 'api_key' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 0,
  },

  // ============================================================================
  // Lemlist Integrations
  // ============================================================================

  {
    key: 'lemlist.add_lead_to_campaign',
    providerKey: 'lemlist',
    actionKey: 'add_lead_to_campaign',
    name: 'Add Lead to Campaign',
    description: 'Push a lead into a Lemlist outreach sequence',
    tags: ['outreach', 'cold email', 'lemlist', 'campaign', 'lead', 'sequence'],
    inputs: [
      { key: 'campaign_id', label: 'Campaign ID', description: 'The Lemlist campaign ID', required: true, type: 'string', placeholder: 'e.g., cam_abc123' },
      { key: 'email', label: 'Lead Email', description: 'Email address of the lead', required: true, type: 'email', placeholder: 'e.g., john@acme.com' },
      { key: 'first_name', label: 'First Name', description: 'Lead\'s first name', required: false, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Lead\'s last name', required: false, type: 'string', placeholder: 'e.g., Doe' },
      { key: 'company_name', label: 'Company', description: 'Lead\'s company', required: false, type: 'string', placeholder: 'e.g., Acme Inc' },
    ],
    output: { primaryField: 'campaignId', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.lemlist.com/api/campaigns/', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 0,
  },

  // ============================================================================
  // Woodpecker Integrations
  // ============================================================================

  {
    key: 'woodpecker.add_lead_to_campaign',
    providerKey: 'woodpecker',
    actionKey: 'add_lead_to_campaign',
    name: 'Add Lead to Campaign',
    description: 'Add a prospect to a Woodpecker cold email campaign',
    tags: ['outreach', 'cold email', 'woodpecker', 'campaign', 'prospect'],
    inputs: [
      { key: 'campaign_id', label: 'Campaign ID', description: 'The Woodpecker campaign ID', required: true, type: 'string', placeholder: 'e.g., 12345' },
      { key: 'email', label: 'Prospect Email', description: 'Email of the prospect', required: true, type: 'email', placeholder: 'e.g., john@acme.com' },
      { key: 'first_name', label: 'First Name', description: 'Prospect\'s first name', required: false, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Prospect\'s last name', required: false, type: 'string', placeholder: 'e.g., Doe' },
      { key: 'company', label: 'Company', description: 'Prospect\'s company', required: false, type: 'string', placeholder: 'e.g., Acme Inc' },
    ],
    output: { primaryField: 'status', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.woodpecker.co/rest/v1/add_prospects_campaign', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 0,
  },

  // ============================================================================
  // SmartLead Integrations
  // ============================================================================

  {
    key: 'smartlead.add_lead_to_campaign',
    providerKey: 'smartlead',
    actionKey: 'add_lead_to_campaign',
    name: 'Add Lead to Campaign',
    description: 'Push a lead into a SmartLead cold email campaign',
    tags: ['outreach', 'cold email', 'smartlead', 'campaign', 'lead'],
    inputs: [
      { key: 'campaign_id', label: 'Campaign ID', description: 'The SmartLead campaign ID', required: true, type: 'string', placeholder: 'e.g., 12345' },
      { key: 'email', label: 'Lead Email', description: 'Email address of the lead', required: true, type: 'email', placeholder: 'e.g., john@acme.com' },
      { key: 'first_name', label: 'First Name', description: 'Lead\'s first name', required: false, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Lead\'s last name', required: false, type: 'string', placeholder: 'e.g., Doe' },
      { key: 'company_name', label: 'Company', description: 'Lead\'s company', required: false, type: 'string', placeholder: 'e.g., Acme Inc' },
    ],
    output: { primaryField: 'status', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://server.smartlead.ai/api/v1/campaigns/', authHeader: 'api_key' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 0,
  },

  // ============================================================================
  // Crunchbase Integrations
  // ============================================================================

  {
    key: 'crunchbase.get_funding_rounds',
    providerKey: 'crunchbase',
    actionKey: 'get_funding_rounds',
    name: 'Get Funding Rounds',
    description: 'Get all funding rounds for a company — amounts, investors, dates',
    tags: ['funding', 'crunchbase', 'startup', 'investors', 'series'],
    inputs: [{ key: 'entity_id', label: 'Company Identifier', description: 'Crunchbase company permalink or domain', required: true, type: 'string', placeholder: 'e.g., stripe or stripe.com' }],
    output: { primaryField: 'properties', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.crunchbase.com/api/v4/entities/organizations/', authHeader: 'user_key' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  {
    key: 'crunchbase.search_companies',
    providerKey: 'crunchbase',
    actionKey: 'search_companies',
    name: 'Search Companies',
    description: 'Search for companies by name, industry, location, or funding status',
    tags: ['search', 'crunchbase', 'companies', 'startup', 'funding'],
    inputs: [{ key: 'query', label: 'Search Query', description: 'Company name or search term', required: true, type: 'string', placeholder: 'e.g., fintech Series A' }],
    output: { primaryField: 'entities', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.crunchbase.com/api/v4/searches/organizations', authHeader: 'user_key' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  // ============================================================================
  // OpenCorporates Integrations
  // ============================================================================

  {
    key: 'opencorporates.search_company',
    providerKey: 'opencorporates',
    actionKey: 'search_company',
    name: 'Search Company',
    description: 'Search for a company in 200M+ worldwide corporate registrations',
    tags: ['company', 'opencorporates', 'registration', 'legal', 'worldwide'],
    inputs: [{ key: 'q', label: 'Company Name', description: 'Company name to search', required: true, type: 'string', placeholder: 'e.g., Stripe Inc' }],
    output: { primaryField: 'companies', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.opencorporates.com/v0.4/companies/search', authHeader: 'api_token' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  {
    key: 'opencorporates.get_company_filings',
    providerKey: 'opencorporates',
    actionKey: 'get_company_filings',
    name: 'Get Company Filings',
    description: 'Get official corporate filings and documents for a registered company',
    tags: ['filings', 'opencorporates', 'documents', 'legal', 'corporate'],
    inputs: [
      { key: 'jurisdiction_code', label: 'Jurisdiction', description: 'Country/state code (e.g., us_de for Delaware)', required: true, type: 'string', placeholder: 'e.g., us_de' },
      { key: 'company_number', label: 'Company Number', description: 'Official registration number', required: true, type: 'string', placeholder: 'e.g., 5787439' },
    ],
    output: { primaryField: 'company', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.opencorporates.com/v0.4/companies/', authHeader: 'api_token' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  // ============================================================================
  // Tracxn Integrations
  // ============================================================================

  {
    key: 'tracxn.get_company_data',
    providerKey: 'tracxn',
    actionKey: 'get_company_data',
    name: 'Get Company Data',
    description: 'Get startup data — funding, valuation, competitive landscape, and growth signals',
    tags: ['startup', 'tracxn', 'funding', 'valuation', 'competitive'],
    inputs: [{ key: 'domain', label: 'Company Domain', description: 'The company domain', required: true, type: 'string', placeholder: 'e.g., stripe.com' }],
    output: { primaryField: 'name', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://tracxn.com/api/2.2/companies', authHeader: 'accessToken' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  // ============================================================================
  // Dealroom Integrations
  // ============================================================================

  {
    key: 'dealroom.get_company_data',
    providerKey: 'dealroom',
    actionKey: 'get_company_data',
    name: 'Get Company Data',
    description: 'Get startup ecosystem data — funding, growth metrics, team size (EU-focused)',
    tags: ['startup', 'dealroom', 'funding', 'europe', 'ecosystem'],
    inputs: [{ key: 'domain', label: 'Company Domain', description: 'The company domain', required: true, type: 'string', placeholder: 'e.g., revolut.com' }],
    output: { primaryField: 'name', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.dealroom.co/api/v2/companies', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  // ============================================================================
  // PhantomBuster Integrations
  // ============================================================================

  {
    key: 'phantombuster.scrape_profile',
    providerKey: 'phantombuster',
    actionKey: 'scrape_profile',
    name: 'Scrape Social Profile',
    description: 'Extract data from a LinkedIn, Twitter, or Instagram profile URL',
    tags: ['scraping', 'phantombuster', 'LinkedIn', 'Twitter', 'Instagram', 'social'],
    inputs: [
      { key: 'profile_url', label: 'Profile URL', description: 'Social media profile URL to scrape', required: true, type: 'url', placeholder: 'e.g., https://linkedin.com/in/johndoe' },
      { key: 'phantom_id', label: 'Phantom ID', description: 'ID of the PhantomBuster phantom to run', required: true, type: 'string', placeholder: 'e.g., 12345' },
    ],
    output: { primaryField: 'output', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.phantombuster.com/api/v2/agents/launch', authHeader: 'X-Phantombuster-Key' },
    rateLimit: { requestsPerSecond: 1 },
    creditCost: 1,
  },

  {
    key: 'phantombuster.run_phantom',
    providerKey: 'phantombuster',
    actionKey: 'run_phantom',
    name: 'Run Phantom',
    description: 'Launch any PhantomBuster automation phantom with custom arguments',
    tags: ['automation', 'phantombuster', 'phantom', 'scraping', 'extraction'],
    inputs: [
      { key: 'phantom_id', label: 'Phantom ID', description: 'ID of the phantom agent to launch', required: true, type: 'string', placeholder: 'e.g., 12345' },
      { key: 'argument', label: 'Argument (JSON)', description: 'JSON argument to pass to the phantom', required: false, type: 'string', placeholder: 'e.g., {"url": "..."}' },
    ],
    output: { primaryField: 'containerId', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.phantombuster.com/api/v2/agents/launch', authHeader: 'X-Phantombuster-Key' },
    rateLimit: { requestsPerSecond: 1 },
    creditCost: 1,
  },

  // ============================================================================
  // Tweetscout Integrations
  // ============================================================================

  {
    key: 'tweetscout.get_twitter_analytics',
    providerKey: 'tweetscout',
    actionKey: 'get_twitter_analytics',
    name: 'Get Twitter Analytics',
    description: 'Get audience analytics for a Twitter/X account — followers, engagement, interests',
    tags: ['Twitter', 'analytics', 'tweetscout', 'audience', 'engagement'],
    inputs: [{ key: 'handle', label: 'Twitter Handle', description: 'Twitter/X username (without @)', required: true, type: 'string', placeholder: 'e.g., elonmusk' }],
    output: { primaryField: 'score', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.tweetscout.io/v2/score/', authHeader: 'ApiKey' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  // ============================================================================
  // SocialData Integrations
  // ============================================================================

  {
    key: 'socialdata.get_twitter_profile',
    providerKey: 'socialdata',
    actionKey: 'get_twitter_profile',
    name: 'Get Twitter Profile',
    description: 'Get full Twitter/X profile data — bio, followers, tweets, verified status',
    tags: ['Twitter', 'profile', 'socialdata', 'X', 'social'],
    inputs: [{ key: 'username', label: 'Twitter Username', description: 'Twitter/X username (without @)', required: true, type: 'string', placeholder: 'e.g., elonmusk' }],
    output: { primaryField: 'name', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.socialdata.tools/twitter/user/', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  // ============================================================================
  // Sendoso Integrations
  // ============================================================================

  {
    key: 'sendoso.send_gift',
    providerKey: 'sendoso',
    actionKey: 'send_gift',
    name: 'Send Gift',
    description: 'Send a gift, swag item, or eGift card to a prospect — physical + digital gifting',
    tags: ['gift', 'sendoso', 'swag', 'outreach', 'eGift', 'sales'],
    inputs: [
      { key: 'recipient_email', label: 'Recipient Email', description: 'Email of the recipient', required: true, type: 'email', placeholder: 'e.g., john@acme.com' },
      { key: 'recipient_name', label: 'Recipient Name', description: 'Full name of the recipient', required: true, type: 'string', placeholder: 'e.g., John Doe' },
      { key: 'gift_type', label: 'Gift Type', description: 'Type of gift (eGift, swag, handwritten)', required: false, type: 'string', placeholder: 'e.g., eGift' },
      { key: 'message', label: 'Personal Message', description: 'A personal note to include with the gift', required: false, type: 'string', placeholder: 'e.g., Thanks for the great meeting!' },
    ],
    output: { primaryField: 'id', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.sendoso.com/v2/sends', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 0,
  },

  // ============================================================================
  // Reachdesk Integrations
  // ============================================================================

  {
    key: 'reachdesk.send_gift',
    providerKey: 'reachdesk',
    actionKey: 'send_gift',
    name: 'Send Gift',
    description: 'Send a direct mail piece or digital gift to a B2B prospect',
    tags: ['gift', 'reachdesk', 'direct mail', 'digital gift', 'outreach'],
    inputs: [
      { key: 'recipient_email', label: 'Recipient Email', description: 'Email of the recipient', required: true, type: 'email', placeholder: 'e.g., john@acme.com' },
      { key: 'recipient_name', label: 'Recipient Name', description: 'Full name of the recipient', required: true, type: 'string', placeholder: 'e.g., John Doe' },
      { key: 'gift_id', label: 'Gift ID', description: 'ID of the gift/campaign from your Reachdesk catalog', required: true, type: 'string', placeholder: 'e.g., gift_123' },
      { key: 'message', label: 'Personal Message', description: 'Message to include', required: false, type: 'string', placeholder: 'e.g., Enjoy this on us!' },
    ],
    output: { primaryField: 'id', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.reachdesk.com/v1/sends', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 0,
  },

  // ============================================================================
  // Alyce Integrations
  // ============================================================================

  {
    key: 'alyce.send_gift',
    providerKey: 'alyce',
    actionKey: 'send_gift',
    name: 'Send Gift',
    description: 'Send an AI-curated personal gift to a prospect — thoughtful gifting at scale',
    tags: ['gift', 'alyce', 'personal', 'AI', 'outreach', 'sales'],
    inputs: [
      { key: 'recipient_email', label: 'Recipient Email', description: 'Email of the recipient', required: true, type: 'email', placeholder: 'e.g., john@acme.com' },
      { key: 'recipient_name', label: 'Recipient Name', description: 'Full name of the recipient', required: true, type: 'string', placeholder: 'e.g., John Doe' },
      { key: 'gift_id', label: 'Gift ID', description: 'ID of the gift from your Alyce catalog', required: false, type: 'string', placeholder: 'e.g., gift_456' },
      { key: 'message', label: 'Personal Message', description: 'A personal note', required: false, type: 'string', placeholder: 'e.g., Thought you might enjoy this!' },
    ],
    output: { primaryField: 'id', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.alyce.com/v1/gifts', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 0,
  },

  // ============================================================================
  // Tye Integrations
  // ============================================================================

  {
    key: 'tye.detect_duplicates',
    providerKey: 'tye',
    actionKey: 'detect_duplicates',
    name: 'Detect Duplicates',
    description: 'Find duplicate records in your CRM data — identify and merge duplicates',
    tags: ['duplicates', 'tye', 'data quality', 'CRM', 'dedup', 'cleaning'],
    inputs: [
      { key: 'email', label: 'Email', description: 'Email to check for duplicates', required: false, type: 'email', placeholder: 'e.g., john@acme.com' },
      { key: 'name', label: 'Full Name', description: 'Name to match against', required: false, type: 'string', placeholder: 'e.g., John Doe' },
      { key: 'company', label: 'Company', description: 'Company name', required: false, type: 'string', placeholder: 'e.g., Acme Inc' },
    ],
    output: { primaryField: 'duplicates', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.tye.io/v1/duplicates', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // NeverBounce Integrations
  // ============================================================================

  {
    key: 'neverbounce.bulk_verify_email',
    providerKey: 'neverbounce',
    actionKey: 'bulk_verify_email',
    name: 'Verify Email',
    description: 'Verify an email address with 99.9% accuracy — valid, invalid, disposable, catch-all',
    tags: ['email verification', 'neverbounce', 'validation', 'bulk', 'accuracy'],
    inputs: [{ key: 'email', label: 'Email Address', description: 'The email to verify', required: true, type: 'email', placeholder: 'e.g., john@acme.com' }],
    output: { primaryField: 'result', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.neverbounce.com/v4/single/check', authHeader: 'key' },
    rateLimit: { requestsPerSecond: 10 },
    creditCost: 1,
  },

  // ============================================================================
  // BriteVerify Integrations
  // ============================================================================

  {
    key: 'briteverify.verify_email',
    providerKey: 'briteverify',
    actionKey: 'verify_email',
    name: 'Verify Email',
    description: 'Real-time email verification — valid, invalid, accept-all, unknown',
    tags: ['email verification', 'briteverify', 'validation', 'real-time'],
    inputs: [{ key: 'email', label: 'Email Address', description: 'The email to verify', required: true, type: 'email', placeholder: 'e.g., john@acme.com' }],
    output: { primaryField: 'status', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://bpi.briteverify.com/api/public/v1/fullverify', authHeader: 'ApiKey' },
    rateLimit: { requestsPerSecond: 10 },
    creditCost: 1,
  },

  // ============================================================================
  // G2 Integrations
  // ============================================================================

  {
    key: 'g2.get_company_reviews',
    providerKey: 'g2',
    actionKey: 'get_company_reviews',
    name: 'Get Company Reviews',
    description: 'Get G2 review data — ratings, review count, satisfaction score for a software product',
    tags: ['reviews', 'G2', 'ratings', 'software', 'social proof', 'competitive'],
    inputs: [{ key: 'product_name', label: 'Product Name', description: 'Name of the software product on G2', required: true, type: 'string', placeholder: 'e.g., Salesforce' }],
    output: { primaryField: 'overall_rating', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://data.g2.com/api/v1/products', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  // ============================================================================
  // Trustpilot Integrations
  // ============================================================================

  {
    key: 'trustpilot.get_business_reviews',
    providerKey: 'trustpilot',
    actionKey: 'get_business_reviews',
    name: 'Get Business Reviews',
    description: 'Get Trustpilot review data — trust score, review count, recent reviews for any business',
    tags: ['reviews', 'trustpilot', 'ratings', 'trust score', 'reputation'],
    inputs: [{ key: 'domain', label: 'Business Domain', description: 'The business website domain', required: true, type: 'string', placeholder: 'e.g., stripe.com' }],
    output: { primaryField: 'score', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.trustpilot.com/v1/business-units/find', authHeader: 'apikey' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  // ============================================================================
  // Birdeye Integrations
  // ============================================================================

  {
    key: 'birdeye.get_reviews',
    providerKey: 'birdeye',
    actionKey: 'get_reviews',
    name: 'Get Reviews',
    description: 'Aggregate reviews from 200+ sites — Google, Yelp, Facebook, and more',
    tags: ['reviews', 'birdeye', 'aggregation', 'Google', 'Yelp', 'reputation'],
    inputs: [
      { key: 'business_id', label: 'Business ID', description: 'Birdeye business ID', required: true, type: 'string', placeholder: 'e.g., 12345' },
      { key: 'source', label: 'Review Source', description: 'Filter by source (google, yelp, facebook, all)', required: false, type: 'string', placeholder: 'e.g., google' },
    ],
    output: { primaryField: 'reviews', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.birdeye.com/resources/v1/review/businessId/', authHeader: 'api_key' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  // ============================================================================
  // Coresignal Integrations
  // ============================================================================

  {
    key: 'coresignal.get_company_employees',
    providerKey: 'coresignal',
    actionKey: 'get_company_employees',
    name: 'Get Company Employees',
    description: 'Get employee data for a company — headcount, roles, departments, growth trends',
    tags: ['employees', 'coresignal', 'company', 'headcount', 'talent'],
    inputs: [{ key: 'domain', label: 'Company Domain', description: 'The company domain', required: true, type: 'string', placeholder: 'e.g., stripe.com' }],
    output: { primaryField: 'employee_count', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.coresignal.com/cdapi/v1/linkedin/company/search/filter', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  {
    key: 'coresignal.search_companies',
    providerKey: 'coresignal',
    actionKey: 'search_companies',
    name: 'Search Companies',
    description: 'Search for companies by industry, size, location, or technology used',
    tags: ['search', 'coresignal', 'companies', 'filter', 'industry'],
    inputs: [
      { key: 'query', label: 'Search Query', description: 'Industry, technology, or company attribute', required: true, type: 'string', placeholder: 'e.g., SaaS companies using React' },
      { key: 'size', label: 'Company Size', description: 'Employee count range', required: false, type: 'string', placeholder: 'e.g., 50-200' },
    ],
    output: { primaryField: 'companies', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.coresignal.com/cdapi/v1/linkedin/company/search/filter', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },

  // ============================================================================
  // Adzuna Integrations
  // ============================================================================

  {
    key: 'adzuna.search_jobs',
    providerKey: 'adzuna',
    actionKey: 'search_jobs',
    name: 'Search Jobs',
    description: 'Search job postings across 16 countries — find companies hiring for specific roles',
    tags: ['jobs', 'adzuna', 'hiring', 'recruitment', 'job postings'],
    inputs: [
      { key: 'what', label: 'Job Title / Keywords', description: 'Job title or keyword to search', required: true, type: 'string', placeholder: 'e.g., software engineer' },
      { key: 'where', label: 'Location', description: 'Location (city or country)', required: false, type: 'string', placeholder: 'e.g., London' },
      { key: 'country', label: 'Country Code', description: '2-letter country code', required: false, type: 'string', placeholder: 'e.g., gb' },
    ],
    output: { primaryField: 'results', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.adzuna.com/v1/api/jobs/', authHeader: 'app_id' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // Arbeitnow Integrations
  // ============================================================================

  {
    key: 'arbeitnow.search_jobs',
    providerKey: 'arbeitnow',
    actionKey: 'search_jobs',
    name: 'Search Jobs',
    description: 'Search remote and tech job listings from Arbeitnow',
    tags: ['jobs', 'arbeitnow', 'remote', 'tech', 'hiring'],
    inputs: [{ key: 'query', label: 'Search Query', description: 'Job title or keyword', required: false, type: 'string', placeholder: 'e.g., python developer' }],
    output: { primaryField: 'data', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://www.arbeitnow.com/api/job-board-api', authHeader: '' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 0,
  },

  // ============================================================================
  // People Data Labs Integrations
  // ============================================================================

  {
    key: 'peopledatalabs.enrich_person',
    providerKey: 'peopledatalabs',
    actionKey: 'enrich_person',
    name: 'Enrich Person',
    description: 'Enrich a person profile — email, phone, job title, company, education, social links',
    tags: ['enrichment', 'peopledatalabs', 'person', 'profile', 'B2B'],
    inputs: [
      { key: 'email', label: 'Email', description: 'Email address to enrich', required: false, type: 'email', placeholder: 'e.g., john@acme.com' },
      { key: 'name', label: 'Full Name', description: 'Person\'s full name', required: false, type: 'string', placeholder: 'e.g., John Doe' },
      { key: 'company', label: 'Company', description: 'Company name', required: false, type: 'string', placeholder: 'e.g., Stripe' },
    ],
    output: { primaryField: 'full_name', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.peopledatalabs.com/v5/person/enrich', authHeader: 'X-Api-Key' },
    rateLimit: { requestsPerSecond: 10 },
    creditCost: 1,
  },

  {
    key: 'peopledatalabs.search_people',
    providerKey: 'peopledatalabs',
    actionKey: 'search_people',
    name: 'Search People',
    description: 'Search 1.5B+ profiles by job title, company, location, skills, and more',
    tags: ['search', 'peopledatalabs', 'people', 'profiles', 'database'],
    inputs: [
      { key: 'query', label: 'Search Query (SQL)', description: 'Elasticsearch SQL query', required: true, type: 'string', placeholder: 'e.g., SELECT * FROM person WHERE job_company_name=\'Stripe\'' },
    ],
    output: { primaryField: 'data', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.peopledatalabs.com/v5/person/search', authHeader: 'X-Api-Key' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // Fixer Integrations
  // ============================================================================

  {
    key: 'fixer.convert_currency',
    providerKey: 'fixer',
    actionKey: 'convert_currency',
    name: 'Convert Currency',
    description: 'Convert an amount from one currency to another using real-time exchange rates',
    tags: ['currency', 'fixer', 'exchange rate', 'conversion', 'financial'],
    inputs: [
      { key: 'from', label: 'From Currency', description: '3-letter currency code', required: true, type: 'string', placeholder: 'e.g., USD' },
      { key: 'to', label: 'To Currency', description: '3-letter currency code', required: true, type: 'string', placeholder: 'e.g., EUR' },
      { key: 'amount', label: 'Amount', description: 'Amount to convert', required: true, type: 'number', placeholder: 'e.g., 100' },
    ],
    output: { primaryField: 'result', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://data.fixer.io/api/convert', authHeader: 'access_key' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  {
    key: 'fixer.get_exchange_rates',
    providerKey: 'fixer',
    actionKey: 'get_exchange_rates',
    name: 'Get Exchange Rates',
    description: 'Get latest exchange rates for 170+ currencies',
    tags: ['currency', 'fixer', 'exchange rates', 'financial'],
    inputs: [
      { key: 'base', label: 'Base Currency', description: 'Base currency code', required: false, type: 'string', placeholder: 'e.g., USD (default: EUR)' },
      { key: 'symbols', label: 'Target Currencies', description: 'Comma-separated currency codes', required: false, type: 'string', placeholder: 'e.g., USD,GBP,JPY' },
    ],
    output: { primaryField: 'rates', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://data.fixer.io/api/latest', authHeader: 'access_key' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // ExchangeRate-API Integrations
  // ============================================================================

  {
    key: 'exchangerateapi.convert_currency',
    providerKey: 'exchangerateapi',
    actionKey: 'convert_currency',
    name: 'Convert Currency',
    description: 'Simple currency conversion for 160+ currencies',
    tags: ['currency', 'exchangerateapi', 'conversion', 'exchange rate'],
    inputs: [
      { key: 'from', label: 'From Currency', description: '3-letter currency code', required: true, type: 'string', placeholder: 'e.g., USD' },
      { key: 'to', label: 'To Currency', description: '3-letter currency code', required: true, type: 'string', placeholder: 'e.g., EUR' },
      { key: 'amount', label: 'Amount', description: 'Amount to convert', required: true, type: 'number', placeholder: 'e.g., 100' },
    ],
    output: { primaryField: 'conversion_result', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://v6.exchangerate-api.com/v6/', authHeader: '' },
    rateLimit: { requestsPerSecond: 10 },
    creditCost: 0,
  },

  // ============================================================================
  // Open Exchange Rates Integrations
  // ============================================================================

  {
    key: 'openexchangerates.get_exchange_rates',
    providerKey: 'openexchangerates',
    actionKey: 'get_exchange_rates',
    name: 'Get Exchange Rates',
    description: 'Get latest exchange rates for all currencies from Open Exchange Rates',
    tags: ['currency', 'openexchangerates', 'exchange rates', 'financial'],
    inputs: [
      { key: 'base', label: 'Base Currency', description: 'Base currency code', required: false, type: 'string', placeholder: 'e.g., USD' },
      { key: 'symbols', label: 'Target Currencies', description: 'Comma-separated codes', required: false, type: 'string', placeholder: 'e.g., EUR,GBP,JPY' },
    ],
    output: { primaryField: 'rates', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://openexchangerates.org/api/latest.json', authHeader: 'app_id' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 0,
  },

  // ============================================================================
  // ScreenshotOne Integrations
  // ============================================================================

  {
    key: 'screenshotone.capture_screenshot',
    providerKey: 'screenshotone',
    actionKey: 'capture_screenshot',
    name: 'Capture Screenshot',
    description: 'Take a screenshot of any website — full page, viewport, or specific element',
    tags: ['screenshot', 'screenshotone', 'website', 'capture', 'visual'],
    inputs: [
      { key: 'url', label: 'Website URL', description: 'The URL to capture', required: true, type: 'url', placeholder: 'e.g., https://stripe.com' },
      { key: 'full_page', label: 'Full Page', description: 'Capture the full page (true/false)', required: false, type: 'string', placeholder: 'e.g., true' },
      { key: 'format', label: 'Format', description: 'Output format (png, jpeg, webp, pdf)', required: false, type: 'string', placeholder: 'e.g., png' },
    ],
    output: { primaryField: 'screenshot_url', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.screenshotone.com/take', authHeader: 'access_key' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  // ============================================================================
  // Urlbox Integrations
  // ============================================================================

  {
    key: 'urlbox.capture_screenshot',
    providerKey: 'urlbox',
    actionKey: 'capture_screenshot',
    name: 'Capture Screenshot',
    description: 'Pixel-perfect website screenshot — responsive rendering at any viewport size',
    tags: ['screenshot', 'urlbox', 'website', 'capture', 'rendering'],
    inputs: [
      { key: 'url', label: 'Website URL', description: 'The URL to capture', required: true, type: 'url', placeholder: 'e.g., https://stripe.com' },
      { key: 'width', label: 'Width', description: 'Viewport width in pixels', required: false, type: 'number', placeholder: 'e.g., 1280' },
      { key: 'height', label: 'Height', description: 'Viewport height in pixels', required: false, type: 'number', placeholder: 'e.g., 800' },
      { key: 'format', label: 'Format', description: 'Output format (png, jpeg, webp, pdf)', required: false, type: 'string', placeholder: 'e.g., png' },
    ],
    output: { primaryField: 'renderUrl', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.urlbox.io/v1/', authHeader: '' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  // ============================================================================
  // Screenshotlayer Integrations
  // ============================================================================

  {
    key: 'screenshotlayer.capture_screenshot',
    providerKey: 'screenshotlayer',
    actionKey: 'capture_screenshot',
    name: 'Capture Screenshot',
    description: 'Simple website screenshot capture — quick and easy via API',
    tags: ['screenshot', 'screenshotlayer', 'website', 'capture', 'simple'],
    inputs: [
      { key: 'url', label: 'Website URL', description: 'The URL to capture', required: true, type: 'url', placeholder: 'e.g., https://stripe.com' },
      { key: 'viewport', label: 'Viewport', description: 'Viewport size (e.g., 1440x900)', required: false, type: 'string', placeholder: 'e.g., 1440x900' },
      { key: 'format', label: 'Format', description: 'Output format (PNG, GIF, JPEG)', required: false, type: 'string', placeholder: 'e.g., PNG' },
    ],
    output: { primaryField: 'screenshot_url', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.screenshotlayer.com/api/capture', authHeader: 'access_key' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // Textmagic Integrations
  // ============================================================================

  {
    key: 'textmagic.send_sms',
    providerKey: 'textmagic',
    actionKey: 'send_sms',
    name: 'Send SMS',
    description: 'Send a text message to a phone number via Textmagic',
    tags: ['SMS', 'textmagic', 'messaging', 'text', 'outreach'],
    inputs: [
      { key: 'phone', label: 'Phone Number', description: 'Recipient phone number with country code', required: true, type: 'string', placeholder: 'e.g., +14155552671' },
      { key: 'text', label: 'Message', description: 'SMS message content (max 160 chars for 1 SMS)', required: true, type: 'string', placeholder: 'e.g., Hi John, thanks for your interest!' },
    ],
    output: { primaryField: 'id', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://rest.textmagic.com/api/v2/messages', authHeader: 'X-TM-Key' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // ClickSend Integrations
  // ============================================================================

  {
    key: 'clicksend.send_sms',
    providerKey: 'clicksend',
    actionKey: 'send_sms',
    name: 'Send SMS',
    description: 'Send an SMS message via ClickSend — supports international numbers',
    tags: ['SMS', 'clicksend', 'messaging', 'text', 'international'],
    inputs: [
      { key: 'to', label: 'Phone Number', description: 'Recipient phone number with country code', required: true, type: 'string', placeholder: 'e.g., +14155552671' },
      { key: 'body', label: 'Message', description: 'SMS message content', required: true, type: 'string', placeholder: 'e.g., Hi John, thanks for your interest!' },
      { key: 'from', label: 'Sender ID', description: 'Sender name or number', required: false, type: 'string', placeholder: 'e.g., MyCompany' },
    ],
    output: { primaryField: 'message_id', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://rest.clicksend.com/v3/sms/send', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  // ============================================================================
  // MessageBird Integrations
  // ============================================================================

  {
    key: 'messagebird.send_sms',
    providerKey: 'messagebird',
    actionKey: 'send_sms',
    name: 'Send SMS',
    description: 'Send an SMS via MessageBird — global coverage, high deliverability',
    tags: ['SMS', 'messagebird', 'messaging', 'text', 'global'],
    inputs: [
      { key: 'recipients', label: 'Phone Number', description: 'Recipient phone number with country code', required: true, type: 'string', placeholder: 'e.g., +14155552671' },
      { key: 'body', label: 'Message', description: 'SMS message content', required: true, type: 'string', placeholder: 'e.g., Hi John, thanks for your interest!' },
      { key: 'originator', label: 'Sender', description: 'Sender name or number', required: false, type: 'string', placeholder: 'e.g., MyApp' },
    ],
    output: { primaryField: 'id', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://rest.messagebird.com/messages', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },

  {
    key: 'messagebird.send_whatsapp',
    providerKey: 'messagebird',
    actionKey: 'send_whatsapp',
    name: 'Send WhatsApp',
    description: 'Send a WhatsApp message via MessageBird — rich media support',
    tags: ['WhatsApp', 'messagebird', 'messaging', 'chat', 'rich media'],
    inputs: [
      { key: 'to', label: 'Phone Number', description: 'Recipient WhatsApp number with country code', required: true, type: 'string', placeholder: 'e.g., +14155552671' },
      { key: 'text', label: 'Message', description: 'WhatsApp message content', required: true, type: 'string', placeholder: 'e.g., Hi John!' },
      { key: 'channel_id', label: 'Channel ID', description: 'MessageBird WhatsApp channel ID', required: true, type: 'string', placeholder: 'e.g., channel_123' },
    ],
    output: { primaryField: 'id', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://conversations.messagebird.com/v1/send', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },

  // ============================================================================
  // ReverseContact Integrations
  // ============================================================================

  // ReverseContact - Reverse Email Lookup
  {
    key: 'reversecontact.reverse_email_lookup',
    providerKey: 'reversecontact',
    actionKey: 'reverse_email_lookup',
    name: 'Reverse Email → LinkedIn',
    description: 'Find the LinkedIn profile associated with an email address',
    tags: ['reverse email', 'linkedin', 'email lookup', 'enrichment', 'reversecontact'],
    inputs: [
      {
        key: 'email',
        label: 'Email Address',
        description: 'The email address to look up',
        required: true,
        type: 'string',
        placeholder: 'e.g., john@acme.com',
      },
    ],
    output: {
      primaryField: 'linkedin_url',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://api.reversecontact.com/enrichment',
      authHeader: 'Authorization',
    },
    rateLimit: {
      requestsPerSecond: 3,
    },
    creditCost: 1,
  },

  // ============================================================================
  // Datagma Integrations
  // ============================================================================

  // Datagma - Enrich Contact
  {
    key: 'datagma.enrich_contact',
    providerKey: 'datagma',
    actionKey: 'enrich_contact',
    name: 'Enrich Contact',
    description: 'Enrich a contact with real-time data — job title, company, job change detection, phone, and email',
    tags: ['enrichment', 'contact', 'job change', 'B2B', 'datagma', 'waterfall', 'real-time'],
    inputs: [
      {
        key: 'data',
        label: 'LinkedIn URL or Email',
        description: 'The LinkedIn profile URL or email address to enrich',
        required: true,
        type: 'string',
        placeholder: 'e.g., https://linkedin.com/in/johndoe or john@acme.com',
      },
    ],
    output: {
      primaryField: 'full_name',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://gateway.datagma.net/api/ingress/v3/full',
      authHeader: 'api_key',
    },
    rateLimit: {
      requestsPerSecond: 2,
    },
    creditCost: 1,
  },

  // ============================================================================
  // PredictLeads Integrations
  // ============================================================================

  // PredictLeads - Get Hiring Signals
  {
    key: 'predictleads.get_hiring_signals',
    providerKey: 'predictleads',
    actionKey: 'get_hiring_signals',
    name: 'Get Hiring Signals',
    description: 'Find active job openings for a company — indicates growth, budget, and hiring intent',
    tags: ['hiring', 'job postings', 'signals', 'intent', 'predictleads', 'growth', 'jobs'],
    inputs: [
      {
        key: 'domain',
        label: 'Company Domain',
        description: 'The company domain to check for job openings',
        required: true,
        type: 'string',
        placeholder: 'e.g., stripe.com',
      },
    ],
    output: {
      primaryField: 'job_openings',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://predictleads.com/api/v2/companies/',
      authHeader: 'X-Api-Token',
    },
    rateLimit: {
      requestsPerSecond: 2,
    },
    creditCost: 1,
  },

  // PredictLeads - Get Company Signals
  {
    key: 'predictleads.get_company_signals',
    providerKey: 'predictleads',
    actionKey: 'get_company_signals',
    name: 'Get Company Signals',
    description: 'Get growth signals for a company — product launches, partnerships, funding, tech adoption',
    tags: ['signals', 'growth', 'funding', 'product launch', 'predictleads', 'intent data'],
    inputs: [
      {
        key: 'domain',
        label: 'Company Domain',
        description: 'The company domain to get signals for',
        required: true,
        type: 'string',
        placeholder: 'e.g., stripe.com',
      },
    ],
    output: {
      primaryField: 'signals',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://predictleads.com/api/v2/companies/',
      authHeader: 'X-Api-Token',
    },
    rateLimit: {
      requestsPerSecond: 2,
    },
    creditCost: 1,
  },

  // ============================================================================
  // BrandFetch Integrations
  // ============================================================================

  // BrandFetch - Get Brand Assets
  {
    key: 'brandfetch.get_brand_assets',
    providerKey: 'brandfetch',
    actionKey: 'get_brand_assets',
    name: 'Get Brand Assets',
    description: 'Get company logos, colors, fonts, and banner images from any domain — perfect for presentations and outreach',
    tags: ['brand', 'logo', 'colors', 'fonts', 'design', 'brandfetch', 'company', 'visual'],
    inputs: [
      {
        key: 'domain',
        label: 'Company Domain',
        description: 'The company domain to fetch brand assets for',
        required: true,
        type: 'string',
        placeholder: 'e.g., stripe.com',
      },
    ],
    output: {
      primaryField: 'name',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://api.brandfetch.io/v2/brands/',
      authHeader: 'Authorization',
    },
    rateLimit: {
      requestsPerSecond: 5,
    },
    creditCost: 1,
  },

  // ============================================================================
  // Proxycurl Integrations
  // ============================================================================

  // Proxycurl - Get LinkedIn Profile
  {
    key: 'proxycurl.get_profile',
    providerKey: 'proxycurl',
    actionKey: 'get_profile',
    name: 'Get LinkedIn Profile',
    description: 'Scrape a LinkedIn profile — get name, headline, experience, education, skills, and more',
    tags: ['linkedin', 'profile', 'scraping', 'enrichment', 'proxycurl', 'experience', 'skills'],
    inputs: [
      {
        key: 'url',
        label: 'LinkedIn Profile URL',
        description: 'The LinkedIn profile URL to scrape',
        required: true,
        type: 'url',
        placeholder: 'e.g., https://linkedin.com/in/johndoe',
      },
    ],
    output: {
      primaryField: 'full_name',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://nubela.co/proxycurl/api/v2/linkedin',
      authHeader: 'Authorization',
    },
    rateLimit: {
      requestsPerSecond: 2,
    },
    creditCost: 1,
  },

  // Proxycurl - Get LinkedIn Company
  {
    key: 'proxycurl.get_company',
    providerKey: 'proxycurl',
    actionKey: 'get_company',
    name: 'Get LinkedIn Company',
    description: 'Scrape a LinkedIn company page — get size, industry, specialties, funding, and more',
    tags: ['linkedin', 'company', 'scraping', 'enrichment', 'proxycurl', 'industry', 'funding'],
    inputs: [
      {
        key: 'url',
        label: 'LinkedIn Company URL',
        description: 'The LinkedIn company page URL to scrape',
        required: true,
        type: 'url',
        placeholder: 'e.g., https://linkedin.com/company/google',
      },
    ],
    output: {
      primaryField: 'name',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://nubela.co/proxycurl/api/linkedin/company',
      authHeader: 'Authorization',
    },
    rateLimit: {
      requestsPerSecond: 2,
    },
    creditCost: 1,
  },

  // ============================================================================
  // Humanlinker Integrations
  // ============================================================================

  // Humanlinker - Generate Icebreaker
  {
    key: 'humanlinker.generate_icebreaker',
    providerKey: 'humanlinker',
    actionKey: 'generate_icebreaker',
    name: 'Generate Icebreaker',
    description: 'Generate AI-powered personalized icebreaker lines for cold outreach based on a prospect\'s profile',
    tags: ['icebreaker', 'personalization', 'cold outreach', 'AI', 'sales', 'humanlinker', 'copywriting'],
    inputs: [
      {
        key: 'linkedin_url',
        label: 'LinkedIn Profile URL',
        description: 'The prospect\'s LinkedIn profile URL (used to analyze their background)',
        required: false,
        type: 'url',
        placeholder: 'e.g., https://linkedin.com/in/johndoe',
      },
      {
        key: 'first_name',
        label: 'First Name',
        description: 'Prospect\'s first name',
        required: true,
        type: 'string',
        placeholder: 'e.g., John',
      },
      {
        key: 'last_name',
        label: 'Last Name',
        description: 'Prospect\'s last name',
        required: false,
        type: 'string',
        placeholder: 'e.g., Doe',
      },
      {
        key: 'company_name',
        label: 'Company Name',
        description: 'Prospect\'s company',
        required: false,
        type: 'string',
        placeholder: 'e.g., Acme Corp',
      },
      {
        key: 'job_title',
        label: 'Job Title',
        description: 'Prospect\'s job title',
        required: false,
        type: 'string',
        placeholder: 'e.g., Head of Sales',
      },
    ],
    output: {
      primaryField: 'icebreaker',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'POST',
      url: 'https://api.humanlinker.com/v1/generate/icebreaker',
      authHeader: 'x-api-key',
    },
    rateLimit: {
      requestsPerSecond: 3,
    },
    creditCost: 1,
  },

  // ============================================================================
  // Abstract API Integrations
  // ============================================================================

  // Abstract API - Email Validation
  {
    key: 'abstractapi.validate_email',
    providerKey: 'abstractapi',
    actionKey: 'validate_email',
    name: 'Validate Email',
    description: 'Validate an email address — check deliverability, MX records, disposable/free detection, and SMTP verification',
    tags: ['email validation', 'email verification', 'deliverability', 'MX', 'abstractapi', 'disposable email'],
    inputs: [
      {
        key: 'email',
        label: 'Email Address',
        description: 'The email address to validate',
        required: true,
        type: 'string',
        placeholder: 'e.g., john@acme.com',
      },
    ],
    output: {
      primaryField: 'deliverability',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://emailvalidation.abstractapi.com/v1/',
      authHeader: 'api_key',
    },
    rateLimit: {
      requestsPerSecond: 1,
    },
  },

  // Abstract API - IP Geolocation
  {
    key: 'abstractapi.geolocate_ip',
    providerKey: 'abstractapi',
    actionKey: 'geolocate_ip',
    name: 'IP Geolocation',
    description: 'Get the geographic location, ISP, timezone, and connection details from an IP address',
    tags: ['IP geolocation', 'location', 'ISP', 'timezone', 'abstractapi', 'geo'],
    inputs: [
      {
        key: 'ip_address',
        label: 'IP Address',
        description: 'The IP address to geolocate',
        required: true,
        type: 'string',
        placeholder: 'e.g., 166.171.248.255',
      },
    ],
    output: {
      primaryField: 'country',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://ipgeolocation.abstractapi.com/v1/',
      authHeader: 'api_key',
    },
    rateLimit: {
      requestsPerSecond: 1,
    },
  },

  // Abstract API - VAT Validation
  {
    key: 'abstractapi.validate_vat',
    providerKey: 'abstractapi',
    actionKey: 'validate_vat',
    name: 'Validate VAT Number',
    description: 'Validate a European VAT number and get company name, address, and country details',
    tags: ['VAT', 'tax', 'validation', 'Europe', 'company', 'abstractapi', 'B2B'],
    inputs: [
      {
        key: 'vat_number',
        label: 'VAT Number',
        description: 'The VAT number to validate (e.g., DE123456789)',
        required: true,
        type: 'string',
        placeholder: 'e.g., DE123456789',
      },
    ],
    output: {
      primaryField: 'valid',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://vat.abstractapi.com/v1/validate/',
      authHeader: 'api_key',
    },
    rateLimit: {
      requestsPerSecond: 1,
    },
  },

  // ============================================================================
  // Hyperise Integrations
  // ============================================================================

  // Hyperise - Create Personalized Image
  {
    key: 'hyperise.create_personalized_image',
    providerKey: 'hyperise',
    actionKey: 'create_personalized_image',
    name: 'Create Personalized Image',
    description: 'Generate a personalized outreach image with the prospect\'s name, company, job title, and logo embedded into your template',
    tags: ['personalization', 'image', 'outreach', 'hyperise', 'personalized image', 'GIF', 'sales', 'cold email', 'ABM'],
    inputs: [
      {
        key: 'first_name',
        label: 'First Name',
        description: 'Prospect\'s first name to personalize the image',
        required: true,
        type: 'string',
        placeholder: 'e.g., John',
      },
      {
        key: 'last_name',
        label: 'Last Name',
        description: 'Prospect\'s last name',
        required: false,
        type: 'string',
        placeholder: 'e.g., Doe',
      },
      {
        key: 'company_name',
        label: 'Company Name',
        description: 'Prospect\'s company name',
        required: false,
        type: 'string',
        placeholder: 'e.g., Acme Corp',
      },
      {
        key: 'job_title',
        label: 'Job Title',
        description: 'Prospect\'s job title',
        required: false,
        type: 'string',
        placeholder: 'e.g., VP of Sales',
      },
      {
        key: 'website',
        label: 'Website',
        description: 'Prospect\'s company website (used to auto-fetch logo)',
        required: false,
        type: 'url',
        placeholder: 'e.g., https://acme.com',
      },
    ],
    output: {
      primaryField: 'image_url',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'POST',
      url: 'https://app.hyperise.io/api/v1/image/render',
      authHeader: 'Authorization',
    },
    rateLimit: {
      requestsPerSecond: 5,
    },
    creditCost: 1,
  },

  // ============================================================================
  // Numverify Integrations
  // ============================================================================

  // Numverify - Validate Phone Number
  {
    key: 'numverify.validate_phone',
    providerKey: 'numverify',
    actionKey: 'validate_phone',
    name: 'Validate Phone Number',
    description: 'Validate a phone number and get carrier, line type (mobile/landline), location, and international formatting',
    tags: ['phone validation', 'phone verification', 'carrier lookup', 'line type', 'mobile', 'landline', 'numverify', 'phone'],
    inputs: [
      {
        key: 'number',
        label: 'Phone Number',
        description: 'The phone number to validate (with country code, e.g., 14158586273)',
        required: true,
        type: 'string',
        placeholder: 'e.g., 14158586273',
      },
      {
        key: 'country_code',
        label: 'Country Code (Optional)',
        description: 'ISO 2-letter country code to narrow validation (e.g., US, GB, FR)',
        required: false,
        type: 'string',
        placeholder: 'e.g., US',
      },
    ],
    output: {
      primaryField: 'valid',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://api.apilayer.com/number_verification/validate',
      authHeader: 'apikey',
    },
    rateLimit: {
      requestsPerSecond: 5,
    },
  },

  // ============================================================================
  // Wappalyzer Integrations
  // ============================================================================

  // Wappalyzer - Technology Lookup
  {
    key: 'wappalyzer.lookup',
    providerKey: 'wappalyzer',
    actionKey: 'lookup',
    name: 'Technology Lookup',
    description: 'Detect the technology stack of any website — CMS, analytics, frameworks, hosting, CDN, payment processors, and more',
    tags: ['technology', 'tech stack', 'technographics', 'wappalyzer', 'CMS', 'framework', 'analytics', 'website profiling', 'enrichment'],
    inputs: [
      {
        key: 'url',
        label: 'Website URL',
        description: 'The website URL to analyze (e.g., https://example.com)',
        required: true,
        type: 'url',
        placeholder: 'e.g., https://stripe.com',
      },
    ],
    output: {
      primaryField: 'technologies',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://api.wappalyzer.com/v2/lookup/',
      authHeader: 'x-api-key',
    },
    rateLimit: {
      requestsPerSecond: 10,
    },
    creditCost: 1,
  },

  // ============================================================================
  // Piloterr Integrations
  // ============================================================================

  // Piloterr - Email Finder
  {
    key: 'piloterr.email_finder',
    providerKey: 'piloterr',
    actionKey: 'email_finder',
    name: 'Find Email',
    description: 'Find a verified professional email address using a full name and company domain or name',
    tags: ['email finder', 'email lookup', 'prospecting', 'enrichment', 'piloterr', 'verified email'],
    inputs: [
      {
        key: 'query',
        label: 'Full Name',
        description: 'The full name of the person',
        required: true,
        type: 'string',
        placeholder: 'e.g., John Doe',
      },
      {
        key: 'company_domain',
        label: 'Company Domain',
        description: 'The company domain (e.g., google.com)',
        required: false,
        type: 'string',
        placeholder: 'e.g., google.com',
      },
      {
        key: 'company_name',
        label: 'Company Name',
        description: 'The company name (alternative to domain)',
        required: false,
        type: 'string',
        placeholder: 'e.g., Google',
      },
    ],
    output: {
      primaryField: 'email',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://piloterr.com/api/v2/email/finder',
      authHeader: 'x-api-key',
    },
    rateLimit: {
      requestsPerSecond: 10,
    },
    creditCost: 1,
  },

  // Piloterr - LinkedIn Profile
  {
    key: 'piloterr.linkedin_profile',
    providerKey: 'piloterr',
    actionKey: 'linkedin_profile',
    name: 'LinkedIn Profile',
    description: 'Scrape a LinkedIn profile to get name, headline, summary, experience, education, skills, and more',
    tags: ['linkedin', 'profile', 'scraping', 'social', 'enrichment', 'piloterr', 'person data'],
    inputs: [
      {
        key: 'query',
        label: 'LinkedIn Profile URL',
        description: 'The LinkedIn profile URL to scrape',
        required: true,
        type: 'url',
        placeholder: 'e.g., https://linkedin.com/in/johndoe',
      },
    ],
    output: {
      primaryField: 'full_name',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://piloterr.com/api/v2/linkedin/profile',
      authHeader: 'x-api-key',
    },
    rateLimit: {
      requestsPerSecond: 5,
    },
    creditCost: 1,
  },

  // Piloterr - LinkedIn Company
  {
    key: 'piloterr.linkedin_company',
    providerKey: 'piloterr',
    actionKey: 'linkedin_company',
    name: 'LinkedIn Company',
    description: 'Scrape a LinkedIn company page to get company info, size, industry, specialties, and more',
    tags: ['linkedin', 'company', 'scraping', 'social', 'enrichment', 'piloterr', 'company data', 'firmographics'],
    inputs: [
      {
        key: 'query',
        label: 'LinkedIn Company URL',
        description: 'The LinkedIn company page URL to scrape',
        required: true,
        type: 'url',
        placeholder: 'e.g., https://linkedin.com/company/google',
      },
    ],
    output: {
      primaryField: 'name',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://piloterr.com/api/v2/linkedin/company',
      authHeader: 'x-api-key',
    },
    rateLimit: {
      requestsPerSecond: 5,
    },
    creditCost: 1,
  },
  // ===================== Serper.dev =====================
  {
    key: 'serperdev.google_search',
    providerKey: 'serperdev',
    actionKey: 'google_search',
    name: 'Google Search',
    description: 'Get Google search results (organic, snippets, people also ask) for any query',
    tags: ['SERP', 'search', 'Google', 'SEO', 'research'],
    inputs: [
      { key: 'q', label: 'Search Query', description: 'The search query to look up on Google', required: true, type: 'string', placeholder: 'e.g., best CRM software 2025' },
      { key: 'gl', label: 'Country Code', description: 'Country for localized results (ISO 3166)', required: false, type: 'string', placeholder: 'e.g., us' },
      { key: 'num', label: 'Number of Results', description: 'Number of results to return (default 10)', required: false, type: 'string', placeholder: 'e.g., 10' },
    ],
    output: { primaryField: 'organic', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://google.serper.dev/search', authHeader: 'X-API-KEY' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },
  // ===================== SerpAPI =====================
  {
    key: 'serpapi.google_search',
    providerKey: 'serpapi',
    actionKey: 'google_search',
    name: 'Google Search',
    description: 'Get Google SERP results — organic, ads, knowledge graph, local results',
    tags: ['SERP', 'search', 'Google', 'SEO', 'research'],
    inputs: [
      { key: 'q', label: 'Search Query', description: 'The search query', required: true, type: 'string', placeholder: 'e.g., best CRM software' },
      { key: 'location', label: 'Location', description: 'Location for localized results', required: false, type: 'string', placeholder: 'e.g., Austin, Texas' },
      { key: 'num', label: 'Number of Results', description: 'Number of results', required: false, type: 'string', placeholder: 'e.g., 10' },
    ],
    output: { primaryField: 'organic_results', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://serpapi.com/search', authHeader: '' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },
  // ===================== ipinfo.io =====================
  {
    key: 'ipinfo.geolocate_ip',
    providerKey: 'ipinfo',
    actionKey: 'geolocate_ip',
    name: 'Geolocate IP',
    description: 'Get geolocation, company, ASN, and carrier data for any IP address',
    tags: ['IP', 'geolocation', 'company', 'ASN', 'location'],
    inputs: [
      { key: 'ip', label: 'IP Address', description: 'IP address to look up', required: true, type: 'string', placeholder: 'e.g., 8.8.8.8' },
    ],
    output: { primaryField: 'ip', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://ipinfo.io/', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },
  // ===================== ip-api.com =====================
  {
    key: 'ipapi.geolocate_ip',
    providerKey: 'ipapi',
    actionKey: 'geolocate_ip',
    name: 'Geolocate IP',
    description: 'Get country, city, ISP, timezone, and coordinates for any IP address (free)',
    tags: ['IP', 'geolocation', 'free', 'location', 'ISP'],
    inputs: [
      { key: 'ip', label: 'IP Address', description: 'IP address to look up', required: true, type: 'string', placeholder: 'e.g., 24.48.0.1' },
    ],
    output: { primaryField: 'query', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'http://ip-api.com/json/', authHeader: '' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 0,
  },
  // ===================== IP2Location =====================
  {
    key: 'ip2location.geolocate_ip',
    providerKey: 'ip2location',
    actionKey: 'geolocate_ip',
    name: 'Geolocate IP',
    description: 'Get geolocation + proxy detection + threat data for any IP address',
    tags: ['IP', 'geolocation', 'proxy', 'threat', 'security'],
    inputs: [
      { key: 'ip', label: 'IP Address', description: 'IP address to look up', required: true, type: 'string', placeholder: 'e.g., 8.8.8.8' },
    ],
    output: { primaryField: 'ip', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.ip2location.io/', authHeader: '' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },
  // ===================== Kickbox =====================
  {
    key: 'kickbox.verify_email',
    providerKey: 'kickbox',
    actionKey: 'verify_email',
    name: 'Verify Email',
    description: 'Verify if an email address is deliverable, with quality scoring',
    tags: ['email', 'verification', 'deliverability', 'validation'],
    inputs: [
      { key: 'email', label: 'Email Address', description: 'Email address to verify', required: true, type: 'string', placeholder: 'e.g., john@example.com' },
    ],
    output: { primaryField: 'result', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.kickbox.com/v2/verify', authHeader: '' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },
  // ===================== Emailable =====================
  {
    key: 'emailable.verify_email',
    providerKey: 'emailable',
    actionKey: 'verify_email',
    name: 'Verify Email',
    description: 'Real-time email verification — deliverable, risky, or undeliverable',
    tags: ['email', 'verification', 'validation', 'deliverability'],
    inputs: [
      { key: 'email', label: 'Email Address', description: 'Email address to verify', required: true, type: 'string', placeholder: 'e.g., john@example.com' },
    ],
    output: { primaryField: 'state', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.emailable.com/v1/verify', authHeader: '' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },
  // ===================== DeBounce =====================
  {
    key: 'debounce.verify_email',
    providerKey: 'debounce',
    actionKey: 'verify_email',
    name: 'Verify Email',
    description: 'Email verification + disposable email detection + catch-all detection',
    tags: ['email', 'verification', 'disposable', 'validation'],
    inputs: [
      { key: 'email', label: 'Email Address', description: 'Email address to verify', required: true, type: 'string', placeholder: 'e.g., john@example.com' },
    ],
    output: { primaryField: 'result', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.debounce.io/v1/', authHeader: '' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },
  // ===================== MillionVerifier =====================
  {
    key: 'millionverifier.verify_email',
    providerKey: 'millionverifier',
    actionKey: 'verify_email',
    name: 'Verify Email',
    description: 'Fast email verification — good, risky, bad, or unknown classification',
    tags: ['email', 'verification', 'bulk', 'validation'],
    inputs: [
      { key: 'email', label: 'Email Address', description: 'Email address to verify', required: true, type: 'string', placeholder: 'e.g., john@example.com' },
    ],
    output: { primaryField: 'result', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.millionverifier.com/api/v3/', authHeader: '' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },
  // ===================== EmailListVerify =====================
  {
    key: 'emaillistverify.verify_email',
    providerKey: 'emaillistverify',
    actionKey: 'verify_email',
    name: 'Verify Email',
    description: 'Email verification — checks deliverability, disposable, role-based emails',
    tags: ['email', 'verification', 'list cleaning', 'validation'],
    inputs: [
      { key: 'email', label: 'Email Address', description: 'Email address to verify', required: true, type: 'string', placeholder: 'e.g., john@example.com' },
    ],
    output: { primaryField: 'status', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://apps.emaillistverify.com/api/verifyEmail', authHeader: '' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },
  // ===================== BuiltWith =====================
  {
    key: 'builtwith.get_tech_stack',
    providerKey: 'builtwith',
    actionKey: 'get_tech_stack',
    name: 'Get Tech Stack',
    description: 'Deep technology detection — get full tech stack for any website/domain',
    tags: ['tech stack', 'technology', 'detection', 'website', 'competitive'],
    inputs: [
      { key: 'domain', label: 'Domain', description: 'Website domain to analyze', required: true, type: 'string', placeholder: 'e.g., example.com' },
    ],
    output: { primaryField: 'Results', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.builtwith.com/v21/api.json', authHeader: '' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },
  // ===================== Bannerbear =====================
  {
    key: 'bannerbear.create_image',
    providerKey: 'bannerbear',
    actionKey: 'create_image',
    name: 'Create Image',
    description: 'Auto-generate a personalized image from a template with dynamic text/images',
    tags: ['image', 'generation', 'template', 'personalization', 'visual'],
    inputs: [
      { key: 'template', label: 'Template ID', description: 'Bannerbear template UID', required: true, type: 'string', placeholder: 'e.g., abc123template' },
      { key: 'modifications', label: 'Modifications (JSON)', description: 'JSON array of modifications to template layers', required: true, type: 'string', placeholder: 'e.g., [{"name":"title","text":"Hello World"}]' },
    ],
    output: { primaryField: 'image_url', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.bannerbear.com/v2/images', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 2 },
    creditCost: 1,
  },
  // ===================== PDF.co =====================
  {
    key: 'pdfco.html_to_pdf',
    providerKey: 'pdfco',
    actionKey: 'html_to_pdf',
    name: 'HTML to PDF',
    description: 'Convert HTML content or a URL to a PDF document',
    tags: ['PDF', 'conversion', 'document', 'generation', 'HTML'],
    inputs: [
      { key: 'url', label: 'URL or HTML', description: 'URL to convert or raw HTML string', required: true, type: 'string', placeholder: 'e.g., https://example.com' },
      { key: 'name', label: 'Output Filename', description: 'Name for the generated PDF', required: false, type: 'string', placeholder: 'e.g., output.pdf' },
    ],
    output: { primaryField: 'url', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.pdf.co/v1/pdf/convert/from/url', authHeader: 'x-api-key' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },
  // ===================== Resend =====================
  {
    key: 'resend.send_email',
    providerKey: 'resend',
    actionKey: 'send_email',
    name: 'Send Email',
    description: 'Send a transactional email via Resend API',
    tags: ['email', 'sending', 'transactional', 'delivery'],
    inputs: [
      { key: 'from', label: 'From Email', description: 'Sender email address (must be verified domain)', required: true, type: 'string', placeholder: 'e.g., you@yourdomain.com' },
      { key: 'to', label: 'To Email', description: 'Recipient email address', required: true, type: 'string', placeholder: 'e.g., john@example.com' },
      { key: 'subject', label: 'Subject', description: 'Email subject line', required: true, type: 'string', placeholder: 'e.g., Welcome aboard!' },
      { key: 'html', label: 'HTML Body', description: 'Email HTML content', required: true, type: 'string', placeholder: 'e.g., <h1>Hello</h1>' },
    ],
    output: { primaryField: 'id', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.resend.com/emails', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },
  // ===================== SendGrid =====================
  {
    key: 'sendgrid.send_email',
    providerKey: 'sendgrid',
    actionKey: 'send_email',
    name: 'Send Email',
    description: 'Send a transactional email via SendGrid API',
    tags: ['email', 'sending', 'transactional', 'delivery', 'marketing'],
    inputs: [
      { key: 'from_email', label: 'From Email', description: 'Sender email address', required: true, type: 'string', placeholder: 'e.g., you@yourdomain.com' },
      { key: 'to_email', label: 'To Email', description: 'Recipient email address', required: true, type: 'string', placeholder: 'e.g., john@example.com' },
      { key: 'subject', label: 'Subject', description: 'Email subject line', required: true, type: 'string', placeholder: 'e.g., Welcome!' },
      { key: 'html_content', label: 'HTML Content', description: 'Email HTML body', required: true, type: 'string', placeholder: 'e.g., <p>Hello World</p>' },
    ],
    output: { primaryField: 'status', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.sendgrid.com/v3/mail/send', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },
  // ===================== Mailgun =====================
  {
    key: 'mailgun.send_email',
    providerKey: 'mailgun',
    actionKey: 'send_email',
    name: 'Send Email',
    description: 'Send a transactional email via Mailgun API',
    tags: ['email', 'sending', 'transactional', 'delivery'],
    inputs: [
      { key: 'domain', label: 'Mailgun Domain', description: 'Your Mailgun sending domain', required: true, type: 'string', placeholder: 'e.g., mg.yourdomain.com' },
      { key: 'from', label: 'From', description: 'Sender name and email', required: true, type: 'string', placeholder: 'e.g., You <you@mg.yourdomain.com>' },
      { key: 'to', label: 'To Email', description: 'Recipient email address', required: true, type: 'string', placeholder: 'e.g., john@example.com' },
      { key: 'subject', label: 'Subject', description: 'Email subject line', required: true, type: 'string', placeholder: 'e.g., Welcome!' },
      { key: 'html', label: 'HTML Body', description: 'Email HTML content', required: true, type: 'string', placeholder: 'e.g., <h1>Hello</h1>' },
    ],
    output: { primaryField: 'id', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.mailgun.net/v3/', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },
  // ===================== Postmark =====================
  {
    key: 'postmark.send_email',
    providerKey: 'postmark',
    actionKey: 'send_email',
    name: 'Send Email',
    description: 'Send a transactional email via Postmark API',
    tags: ['email', 'sending', 'transactional', 'delivery', 'fast'],
    inputs: [
      { key: 'From', label: 'From Email', description: 'Sender email (must be verified Sender Signature)', required: true, type: 'string', placeholder: 'e.g., you@yourdomain.com' },
      { key: 'To', label: 'To Email', description: 'Recipient email address', required: true, type: 'string', placeholder: 'e.g., john@example.com' },
      { key: 'Subject', label: 'Subject', description: 'Email subject line', required: true, type: 'string', placeholder: 'e.g., Welcome!' },
      { key: 'HtmlBody', label: 'HTML Body', description: 'Email HTML content', required: true, type: 'string', placeholder: 'e.g., <h1>Hello</h1>' },
    ],
    output: { primaryField: 'MessageID', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.postmarkapp.com/email', authHeader: 'X-Postmark-Server-Token' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },
  // ===================== Apollo.io =====================
  {
    key: 'apollo.enrich_person',
    providerKey: 'apollo',
    actionKey: 'enrich_person',
    name: 'Enrich Person',
    description: 'Enrich a person by email — get job title, company, phone, LinkedIn, and more',
    tags: ['enrichment', 'person', 'B2B', 'contact', 'Apollo'],
    inputs: [
      { key: 'email', label: 'Email Address', description: 'Email address to enrich', required: true, type: 'string', placeholder: 'e.g., john@example.com' },
    ],
    output: { primaryField: 'name', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.apollo.io/api/v1/people/match', authHeader: 'X-Api-Key' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },
  {
    key: 'apollo.search_people',
    providerKey: 'apollo',
    actionKey: 'search_people',
    name: 'Search People',
    description: 'Search for people by job title, company, location, and other criteria',
    tags: ['search', 'people', 'B2B', 'prospecting', 'Apollo'],
    inputs: [
      { key: 'person_titles', label: 'Job Titles', description: 'Job titles to search (comma-separated)', required: false, type: 'string', placeholder: 'e.g., CEO, CTO' },
      { key: 'q_organization_domains', label: 'Company Domains', description: 'Company domains (comma-separated)', required: false, type: 'string', placeholder: 'e.g., apollo.io, salesforce.com' },
      { key: 'person_locations', label: 'Locations', description: 'Locations (comma-separated)', required: false, type: 'string', placeholder: 'e.g., San Francisco, New York' },
    ],
    output: { primaryField: 'people', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.apollo.io/api/v1/mixed_people/search', authHeader: 'X-Api-Key' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },
  // ===================== RocketReach =====================
  {
    key: 'rocketreach.lookup_person',
    providerKey: 'rocketreach',
    actionKey: 'lookup_person',
    name: 'Lookup Person',
    description: 'Find email + phone for a person by name and company',
    tags: ['email', 'phone', 'finder', 'person', 'B2B'],
    inputs: [
      { key: 'name', label: 'Full Name', description: 'Person\'s full name', required: true, type: 'string', placeholder: 'e.g., John Smith' },
      { key: 'current_employer', label: 'Company', description: 'Current employer name', required: true, type: 'string', placeholder: 'e.g., Google' },
    ],
    output: { primaryField: 'name', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://api.rocketreach.co/v2/api/lookupProfile', authHeader: 'Api-Key' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },
  // ===================== FullContact =====================
  {
    key: 'fullcontact.enrich_person',
    providerKey: 'fullcontact',
    actionKey: 'enrich_person',
    name: 'Enrich Person',
    description: 'Enrich a person by email — get social profiles, demographics, employment',
    tags: ['enrichment', 'person', 'identity', 'resolution', 'B2B'],
    inputs: [
      { key: 'email', label: 'Email Address', description: 'Email address to enrich', required: true, type: 'string', placeholder: 'e.g., john@example.com' },
    ],
    output: { primaryField: 'fullName', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.fullcontact.com/v3/person.enrich', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },
  {
    key: 'fullcontact.enrich_company',
    providerKey: 'fullcontact',
    actionKey: 'enrich_company',
    name: 'Enrich Company',
    description: 'Enrich a company by domain — get industry, size, social profiles, location',
    tags: ['enrichment', 'company', 'domain', 'identity', 'B2B'],
    inputs: [
      { key: 'domain', label: 'Domain', description: 'Company domain to enrich', required: true, type: 'string', placeholder: 'e.g., example.com' },
    ],
    output: { primaryField: 'name', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.fullcontact.com/v3/company.enrich', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 5 },
    creditCost: 1,
  },
  // ===================== Icypeas =====================
  {
    key: 'icypeas.find_email',
    providerKey: 'icypeas',
    actionKey: 'find_email',
    name: 'Find Email',
    description: 'Find professional email from first name, last name, and company domain',
    tags: ['email', 'finder', 'B2B', 'prospecting'],
    inputs: [
      { key: 'first_name', label: 'First Name', description: 'Person\'s first name', required: true, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Person\'s last name', required: true, type: 'string', placeholder: 'e.g., Smith' },
      { key: 'domain', label: 'Domain', description: 'Company domain', required: true, type: 'string', placeholder: 'e.g., example.com' },
    ],
    output: { primaryField: 'email', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://app.icypeas.com/api/email-search', authHeader: 'Authorization' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },
  // ===================== Skrapp.io =====================
  {
    key: 'skrapp.find_email',
    providerKey: 'skrapp',
    actionKey: 'find_email',
    name: 'Find Email',
    description: 'Find business email from first name, last name, and company domain',
    tags: ['email', 'finder', 'B2B', 'LinkedIn', 'prospecting'],
    inputs: [
      { key: 'first_name', label: 'First Name', description: 'Person\'s first name', required: true, type: 'string', placeholder: 'e.g., John' },
      { key: 'last_name', label: 'Last Name', description: 'Person\'s last name', required: true, type: 'string', placeholder: 'e.g., Smith' },
      { key: 'domain', label: 'Domain', description: 'Company website domain', required: true, type: 'string', placeholder: 'e.g., example.com' },
    ],
    output: { primaryField: 'email', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.skrapp.io/api/v2/find', authHeader: 'X-Access-Key' },
    rateLimit: { requestsPerSecond: 3 },
    creditCost: 1,
  },
  // ===================== PageSpeed Insights =====================
  {
    key: 'pagespeed.analyze_url',
    providerKey: 'pagespeed',
    actionKey: 'analyze_url',
    name: 'Analyze URL',
    description: 'Get performance score, Core Web Vitals, and optimization suggestions for any URL',
    tags: ['performance', 'SEO', 'speed', 'website', 'Google', 'free'],
    inputs: [
      { key: 'url', label: 'URL', description: 'Full URL to analyze', required: true, type: 'string', placeholder: 'e.g., https://example.com' },
      { key: 'strategy', label: 'Strategy', description: 'Device strategy: mobile or desktop', required: false, type: 'string', placeholder: 'e.g., mobile' },
    ],
    output: { primaryField: 'lighthouseResult', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed', authHeader: '' },
    rateLimit: { requestsPerSecond: 1 },
    creditCost: 0,
  },
  // ===================== VirusTotal =====================
  {
    key: 'virustotal.scan_url',
    providerKey: 'virustotal',
    actionKey: 'scan_url',
    name: 'Scan URL',
    description: 'Scan a URL for malware, phishing, and other threats across 70+ engines',
    tags: ['security', 'malware', 'phishing', 'URL', 'threat'],
    inputs: [
      { key: 'url', label: 'URL', description: 'URL to scan', required: true, type: 'string', placeholder: 'e.g., https://example.com' },
    ],
    output: { primaryField: 'data', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://www.virustotal.com/api/v3/urls', authHeader: 'x-apikey' },
    rateLimit: { requestsPerSecond: 1 },
    creditCost: 1,
  },
  {
    key: 'virustotal.get_domain_report',
    providerKey: 'virustotal',
    actionKey: 'get_domain_report',
    name: 'Get Domain Report',
    description: 'Get full threat report for a domain — malware, WHOIS, DNS, and detection results',
    tags: ['security', 'domain', 'threat', 'WHOIS', 'DNS'],
    inputs: [
      { key: 'domain', label: 'Domain', description: 'Domain to get report for', required: true, type: 'string', placeholder: 'e.g., example.com' },
    ],
    output: { primaryField: 'data', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://www.virustotal.com/api/v3/domains/', authHeader: 'x-apikey' },
    rateLimit: { requestsPerSecond: 1 },
    creditCost: 1,
  },

  // ===================== Google Sheets (OAuth) =====================
  {
    key: 'google_sheets.lookup_row',
    providerKey: 'google_sheets',
    actionKey: 'lookup_row',
    name: 'Lookup Row',
    description: 'Search for a row in your Google Sheet by a key column and return its data',
    tags: ['Google Sheets', 'spreadsheet', 'lookup', 'search', 'OAuth', 'enrich'],
    inputs: [
      { key: 'spreadsheet_id', label: 'Spreadsheet ID', description: 'The ID from the spreadsheet URL', required: true, type: 'string', placeholder: 'e.g., 1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms' },
      { key: 'sheet_name', label: 'Sheet Name', description: 'Name of the sheet/tab', required: true, type: 'string', placeholder: 'e.g., Sheet1' },
      { key: 'search_column', label: 'Search Column', description: 'Column header to search in', required: true, type: 'string', placeholder: 'e.g., Email' },
      { key: 'search_value', label: 'Search Value', description: 'Value to search for', required: true, type: 'string', placeholder: 'e.g., john@example.com' },
    ],
    output: { primaryField: 'found', storeMode: 'full_object' },
    endpoint: { method: 'GET', url: 'https://sheets.googleapis.com/v4/spreadsheets/', authHeader: 'Authorization' },
    creditCost: 1,
  },
  {
    key: 'google_sheets.append_row',
    providerKey: 'google_sheets',
    actionKey: 'append_row',
    name: 'Append Row',
    description: 'Add a new row to the end of your Google Sheet',
    tags: ['Google Sheets', 'spreadsheet', 'append', 'write', 'export', 'OAuth', 'push'],
    inputs: [
      { key: 'spreadsheet_id', label: 'Spreadsheet ID', description: 'The ID from the spreadsheet URL', required: true, type: 'string', placeholder: 'e.g., 1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms' },
      { key: 'sheet_name', label: 'Sheet Name', description: 'Name of the sheet/tab', required: true, type: 'string', placeholder: 'e.g., Sheet1' },
      { key: 'row_data', label: 'Row Data (JSON)', description: 'JSON object with column headers as keys', required: true, type: 'string', placeholder: 'e.g., {"Name": "John", "Email": "john@example.com"}' },
    ],
    output: { primaryField: 'updatedRows', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://sheets.googleapis.com/v4/spreadsheets/', authHeader: 'Authorization' },
    creditCost: 1,
  },
  {
    key: 'google_sheets.update_row',
    providerKey: 'google_sheets',
    actionKey: 'update_row',
    name: 'Update Row',
    description: 'Find a row by key column and update its values',
    tags: ['Google Sheets', 'spreadsheet', 'update', 'write', 'sync', 'OAuth'],
    inputs: [
      { key: 'spreadsheet_id', label: 'Spreadsheet ID', description: 'The ID from the spreadsheet URL', required: true, type: 'string', placeholder: 'e.g., 1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms' },
      { key: 'sheet_name', label: 'Sheet Name', description: 'Name of the sheet/tab', required: true, type: 'string', placeholder: 'e.g., Sheet1' },
      { key: 'search_column', label: 'Key Column', description: 'Column to find the row by', required: true, type: 'string', placeholder: 'e.g., Email' },
      { key: 'search_value', label: 'Key Value', description: 'Value to match', required: true, type: 'string', placeholder: 'e.g., john@example.com' },
      { key: 'update_data', label: 'Update Data (JSON)', description: 'JSON object with columns to update', required: true, type: 'string', placeholder: 'e.g., {"Status": "Contacted", "Notes": "Called on Monday"}' },
    ],
    output: { primaryField: 'updated', storeMode: 'full_object' },
    endpoint: { method: 'PUT', url: 'https://sheets.googleapis.com/v4/spreadsheets/', authHeader: 'Authorization' },
    creditCost: 1,
  },

  // ===================== Gmail (OAuth) =====================
  {
    key: 'gmail.send_email',
    providerKey: 'gmail',
    actionKey: 'send_email',
    name: 'Send Email',
    description: 'Send a personalized email from your Gmail account',
    tags: ['Gmail', 'email', 'send', 'outreach', 'OAuth', 'push'],
    inputs: [
      { key: 'to', label: 'To', description: 'Recipient email address', required: true, type: 'email', placeholder: 'e.g., john@example.com' },
      { key: 'subject', label: 'Subject', description: 'Email subject line', required: true, type: 'string', placeholder: 'e.g., Quick question about {{company}}' },
      { key: 'body', label: 'Body (HTML)', description: 'Email body content (HTML supported)', required: true, type: 'string', placeholder: 'e.g., Hi {{first_name}}, ...' },
      { key: 'cc', label: 'CC', description: 'CC recipients (comma-separated)', required: false, type: 'string', placeholder: 'e.g., manager@company.com' },
    ],
    output: { primaryField: 'messageId', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', authHeader: 'Authorization' },
    creditCost: 1,
  },

  // ===================== HubSpot (OAuth) =====================
  {
    key: 'hubspot.lookup_contact',
    providerKey: 'hubspot',
    actionKey: 'lookup_contact',
    name: 'Lookup Contact',
    description: 'Search for a contact in your HubSpot CRM by email',
    tags: ['HubSpot', 'CRM', 'contact', 'lookup', 'search', 'OAuth', 'enrich'],
    inputs: [
      { key: 'email', label: 'Email', description: 'Email address to search for', required: true, type: 'email', placeholder: 'e.g., john@example.com' },
    ],
    output: { primaryField: 'lifecyclestage', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.hubapi.com/crm/v3/objects/contacts/search', authHeader: 'Authorization' },
    creditCost: 1,
  },
  {
    key: 'hubspot.create_contact',
    providerKey: 'hubspot',
    actionKey: 'create_contact',
    name: 'Create Contact',
    description: 'Create a new contact in your HubSpot CRM',
    tags: ['HubSpot', 'CRM', 'contact', 'create', 'push', 'OAuth', 'sync'],
    inputs: [
      { key: 'email', label: 'Email', description: 'Contact email address', required: true, type: 'email', placeholder: 'e.g., john@example.com' },
      { key: 'firstname', label: 'First Name', description: 'Contact first name', required: false, type: 'string', placeholder: 'e.g., John' },
      { key: 'lastname', label: 'Last Name', description: 'Contact last name', required: false, type: 'string', placeholder: 'e.g., Doe' },
      { key: 'company', label: 'Company', description: 'Company name', required: false, type: 'string', placeholder: 'e.g., Acme Inc' },
      { key: 'phone', label: 'Phone', description: 'Phone number', required: false, type: 'string', placeholder: 'e.g., +1 555 123 4567' },
      { key: 'jobtitle', label: 'Job Title', description: 'Job title', required: false, type: 'string', placeholder: 'e.g., CEO' },
    ],
    output: { primaryField: 'id', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.hubapi.com/crm/v3/objects/contacts', authHeader: 'Authorization' },
    creditCost: 1,
  },
  {
    key: 'hubspot.update_contact',
    providerKey: 'hubspot',
    actionKey: 'update_contact',
    name: 'Update Contact',
    description: 'Update an existing contact in your HubSpot CRM',
    tags: ['HubSpot', 'CRM', 'contact', 'update', 'sync', 'OAuth'],
    inputs: [
      { key: 'email', label: 'Email', description: 'Contact email (used to find the contact)', required: true, type: 'email', placeholder: 'e.g., john@example.com' },
      { key: 'properties', label: 'Properties (JSON)', description: 'JSON object of properties to update', required: true, type: 'string', placeholder: 'e.g., {"lifecyclestage": "customer", "phone": "+1 555 123 4567"}' },
    ],
    output: { primaryField: 'updated', storeMode: 'full_object' },
    endpoint: { method: 'PATCH', url: 'https://api.hubapi.com/crm/v3/objects/contacts/', authHeader: 'Authorization' },
    creditCost: 1,
  },
  {
    key: 'hubspot.lookup_company',
    providerKey: 'hubspot',
    actionKey: 'lookup_company',
    name: 'Lookup Company',
    description: 'Search for a company in your HubSpot CRM by domain',
    tags: ['HubSpot', 'CRM', 'company', 'lookup', 'search', 'OAuth', 'enrich'],
    inputs: [
      { key: 'domain', label: 'Domain', description: 'Company domain to search for', required: true, type: 'string', placeholder: 'e.g., acme.com' },
    ],
    output: { primaryField: 'name', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://api.hubapi.com/crm/v3/objects/companies/search', authHeader: 'Authorization' },
    creditCost: 1,
  },

  // ===================== Slack (OAuth) =====================
  {
    key: 'slack.send_message',
    providerKey: 'slack',
    actionKey: 'send_message',
    name: 'Send Message',
    description: 'Send a message to a Slack channel',
    tags: ['Slack', 'notification', 'message', 'alert', 'OAuth', 'push'],
    inputs: [
      { key: 'channel', label: 'Channel', description: 'Channel name or ID (e.g., #sales-alerts or C1234567890)', required: true, type: 'string', placeholder: 'e.g., #sales-alerts' },
      { key: 'text', label: 'Message', description: 'Message text (supports Slack markdown)', required: true, type: 'string', placeholder: 'e.g., New lead: {{name}} from {{company}}' },
    ],
    output: { primaryField: 'ts', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://slack.com/api/chat.postMessage', authHeader: 'Authorization' },
    creditCost: 0,
  },
  {
    key: 'slack.send_dm',
    providerKey: 'slack',
    actionKey: 'send_dm',
    name: 'Send Direct Message',
    description: 'Send a direct message to a Slack user',
    tags: ['Slack', 'notification', 'DM', 'direct message', 'alert', 'OAuth'],
    inputs: [
      { key: 'user_email', label: 'User Email', description: 'Slack user email to DM', required: true, type: 'email', placeholder: 'e.g., sarah@company.com' },
      { key: 'text', label: 'Message', description: 'Message text', required: true, type: 'string', placeholder: 'e.g., Your lead {{name}} just opened an email!' },
    ],
    output: { primaryField: 'ts', storeMode: 'full_object' },
    endpoint: { method: 'POST', url: 'https://slack.com/api/chat.postMessage', authHeader: 'Authorization' },
    creditCost: 0,
  },
];

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Get all integrations
 */
export function getAllIntegrations(): IntegrationDefinition[] {
  return INTEGRATIONS;
}

/**
 * Get integration by key
 */
export function getIntegration(key: string): IntegrationDefinition | undefined {
  return INTEGRATIONS.find(i => i.key === key);
}

/**
 * Get provider by key
 */
export function getProvider(key: string): IntegrationProvider | undefined {
  return PROVIDERS[key];
}

/**
 * Get all integrations for a provider
 */
export function getIntegrationsByProvider(providerKey: string): IntegrationDefinition[] {
  return INTEGRATIONS.filter(i => i.providerKey === providerKey);
}

/**
 * Search integrations by query (searches name, description, tags, and provider name)
 */
export function searchIntegrations(query: string): IntegrationDefinition[] {
  if (!query.trim()) {
    return INTEGRATIONS;
  }

  const lowerQuery = query.toLowerCase().trim();

  return INTEGRATIONS.filter(integration => {
    const provider = PROVIDERS[integration.providerKey];
    
    // Search in integration name
    if (integration.name.toLowerCase().includes(lowerQuery)) return true;
    
    // Search in integration description
    if (integration.description.toLowerCase().includes(lowerQuery)) return true;
    
    // Search in tags
    if (integration.tags.some(tag => tag.toLowerCase().includes(lowerQuery))) return true;
    
    // Search in provider name
    if (provider?.name.toLowerCase().includes(lowerQuery)) return true;
    
    // Search in action key
    if (integration.actionKey.toLowerCase().includes(lowerQuery)) return true;
    
    return false;
  });
}

/**
 * Group integrations by provider
 */
export function getIntegrationsGroupedByProvider(): Record<string, IntegrationDefinition[]> {
  const grouped: Record<string, IntegrationDefinition[]> = {};
  
  for (const integration of INTEGRATIONS) {
    if (!grouped[integration.providerKey]) {
      grouped[integration.providerKey] = [];
    }
    grouped[integration.providerKey].push(integration);
  }
  
  return grouped;
}

/**
 * Get unique tags from all integrations
 */
export function getAllTags(): string[] {
  const tagSet = new Set<string>();
  for (const integration of INTEGRATIONS) {
    for (const tag of integration.tags) {
      tagSet.add(tag);
    }
  }
  return Array.from(tagSet).sort();
}
