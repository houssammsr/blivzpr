/**
 * Global allowlist of trusted API hosts for HTTP API enrichment.
 * Requests to hosts not in this list will require admin review.
 */

export const GLOBAL_ALLOWED_HOSTS: string[] = [
  // Email Finding & Verification
  'api.hunter.io',
  'api.apollo.io',
  'api.zerobounce.net',
  'api-us.zerobounce.net',
  'api-eu.zerobounce.net',
  'api.peopledatalabs.com',
  'sandbox.api.peopledatalabs.com',
  'person.clearbit.com',
  'company.clearbit.com',
  'api.zoominfo.com',
  'api.leadiq.com',
  'gateway.datagma.net',
  'app.findymail.com',
  'api.contactout.com',
  'api.leadmagic.io',
  'app.fullenrich.com',
  'api.dropcontact.com',
  'api.enrow.io',
  'app.icypeas.com',
  'api.prospeo.io',
  'api.firmable.com',
  'api.rocketreach.co',
  'app.bettercontact.rocks',
  'wiza.co',
  'api.neverbounce.com',
  'api.debounce.io',

  // Phone Number & Social Data
  'api-v2.forager.ai',
  'api.signalhire.com',
  'api.rb2b.com',
  'api.upcell.io',
  'api.livedata.com',
  'api.trestleiq.com',
  'api.sureconnect.com',

  // Company & Firmographic Data
  'api.hginsights.com',
  'api.owler.com',
  'api.pitchbook.com',
  'api.ocean.io',
  'api.crunchbase.com',
  'storeleads.app',
  'api.builtwith.com',
  'api.semrush.com',
  'api.similarweb.com',
  'api.trustradius.com',
  'api.harmonic.ai',
  'api.dealroom.co',
  'api.hithorizons.com',

  // AI & Content Generation
  'api.openai.com',
  'api.anthropic.com',
  'generativelanguage.googleapis.com',
  'api.deepseek.com',
  'api.mistral.ai',
  'api.cohere.ai',
  'api.perplexity.ai',

  // Sales & Campaign Automation
  'login.salesforce.com',
  'test.salesforce.com',
  '*.my.salesforce.com',
  'api.hubapi.com',
  '*.pipedrive.com',
  'api.outreach.io',
  'api.salesloft.com',
  'api.lemlist.com',
  'server.smartlead.ai',
  'api.instantly.ai',
  'api.reply.io',
  '*.api-us1.com',
  '*.crm.dynamics.com',
  'api.close.com',
  'api.gong.io',

  // Influencer & Social Intelligence
  'api.modash.io',
  'api.trigify.io',
  'api.upfluence.com',
  'api.influencers.club',
  'api.adbeat.com',

  // Intent & Lead Scoring
  'api.madkudu.com',
  'api.theswarm.com',
  'api.crossbeam.com',

  // Data & Database Integrations
  'sheets.googleapis.com',
  'api.airtable.com',
  'api.notion.com',
  '*.snowflakecomputing.com',
  'coda.io',

  // Web Scraping & Data Collection
  'api.zenrows.com',
  'phantombuster.com',
  'api.phantombuster.com',
  'api.brightdata.com',
  'maps.googleapis.com',
  'places.googleapis.com',
  'customsearch.googleapis.com',
  'hacker-news.firebaseio.com',

  // Email Quality & Outreach Tools
  'api.lavender.ai',
  'api.twain.ai',
  'api.lagrowthmachine.com',
  'api.mixrank.com',

  // Geographic & Location Services
  'api.mapbox.com',
  'pagespeedonline.googleapis.com',

  // Video & Multimedia
  'api.heygen.com',
  'api.captions.ai',
  'api.loom.com',
  'api-gw.sendspark.com',

  // Communication & Collaboration
  'slack.com',
  'graph.microsoft.com',
  'api.typeform.com',
  'api.eu.typeform.com',
  'api.linkedin.com',
  'track.customer.io',
  'track-eu.customer.io',
  'api.customer.io',
  'api-eu.customer.io',
];

/**
 * Check if a host matches the global allowlist.
 * Supports exact matches and wildcard patterns (e.g., *.example.com).
 */
export function isHostInGlobalAllowlist(host: string): boolean {
  const hostLower = host.toLowerCase();

  // Remove port if present
  const hostWithoutPort = hostLower.includes(':') ? hostLower.split(':')[0] : hostLower;

  for (const pattern of GLOBAL_ALLOWED_HOSTS) {
    const patternLower = pattern.toLowerCase();

    // Exact match
    if (hostWithoutPort === patternLower) {
      return true;
    }

    // Wildcard match (*.example.com)
    if (patternLower.startsWith('*.')) {
      const suffix = patternLower.slice(1); // .example.com
      if (hostWithoutPort.endsWith(suffix) || hostWithoutPort === patternLower.slice(2)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Check if a host matches a list of allowed host patterns.
 * Supports exact matches and wildcard patterns.
 */
export function isHostAllowedByPatterns(host: string, allowedHosts: string[]): boolean {
  if (!allowedHosts || allowedHosts.length === 0) {
    return true; // No restrictions
  }

  const hostLower = host.toLowerCase();
  const hostWithoutPort = hostLower.includes(':') ? hostLower.split(':')[0] : hostLower;

  for (const pattern of allowedHosts) {
    const patternLower = pattern.toLowerCase();

    // Exact match
    if (hostWithoutPort === patternLower) {
      return true;
    }

    // Wildcard match (*.example.com)
    if (patternLower.startsWith('*.')) {
      const suffix = patternLower.slice(1); // .example.com
      if (hostWithoutPort.endsWith(suffix) || hostWithoutPort === patternLower.slice(2)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Extract hostname from a URL string.
 * Returns null if URL is invalid.
 */
export function extractHostFromUrl(urlTemplate: string): string | null {
  try {
    // Remove template variables for URL parsing
    const cleanUrl = urlTemplate.replace(/\{\{[^}]+\}\}/g, 'placeholder');
    const url = new URL(cleanUrl);
    return url.hostname;
  } catch {
    return null;
  }
}
