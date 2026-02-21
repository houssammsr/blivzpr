"""
Integration Service for executing integration API requests

Supports provider-specific handlers for different integrations.
"""

import logging
import httpx
from typing import Dict, Any, Optional
import re

from utils.errors import IntegrationError, RateLimitError
from .google_slides_service import GoogleSlidesService
from .google_oauth_service import GoogleOAuthService
from .hubspot_oauth_service import get_hubspot_oauth_service
from .slack_oauth_service import get_slack_oauth_service

logger = logging.getLogger(__name__)

# Integration registry - mirrors frontend registry
INTEGRATIONS = {
    'prospeo.find_email': {
        'endpoint': 'https://api.prospeo.io/email-finder',
        'method': 'POST',
        'auth_header': 'X-KEY',
        'input_keys': ['full_name', 'company'],
    },
    'prospeo.verify_email': {
        'endpoint': 'https://api.prospeo.io/email-verifier',
        'method': 'POST',
        'auth_header': 'X-KEY',
        'input_keys': ['email'],
    },
    'prospeo.domain_search': {
        'endpoint': 'https://api.prospeo.io/domain-search',
        'method': 'POST',
        'auth_header': 'X-KEY',
        'input_keys': ['domain'],
    },
    'prospeo.linkedin_email': {
        'endpoint': 'https://api.prospeo.io/linkedin-email-finder',
        'method': 'POST',
        'auth_header': 'X-KEY',
        'input_keys': ['linkedin_url'],
    },
    # ZeroBounce integrations
    'zerobounce.validate_email': {
        'endpoint': 'https://api.zerobounce.net/v2/validate',
        'method': 'GET',
        'auth_type': 'query_param',  # API key passed as query param
        'auth_param': 'api_key',
        'input_keys': ['email'],
    },
    # Tomba integrations
    'tomba.domain_search': {
        'endpoint': 'https://api.tomba.io/v1/domain-search',
        'method': 'GET',
        'auth_type': 'header',
        'input_keys': ['domain'],
    },
    'tomba.email_finder': {
        'endpoint': 'https://api.tomba.io/v1/email-finder',
        'method': 'GET',
        'auth_type': 'header',
        'input_keys': ['full_name', 'domain'],
    },
    'tomba.verify_email': {
        'endpoint': 'https://api.tomba.io/v1/email-verifier',
        'method': 'GET',
        'auth_type': 'header',
        'input_keys': ['email'],
    },
    'tomba.author_finder': {
        'endpoint': 'https://api.tomba.io/v1/author-finder',
        'method': 'GET',
        'auth_type': 'header',
        'input_keys': ['url'],
    },
    'tomba.linkedin_finder': {
        'endpoint': 'https://api.tomba.io/v1/linkedin',
        'method': 'GET',
        'auth_type': 'header',
        'input_keys': ['url'],
    },
    'tomba.enrich': {
        'endpoint': 'https://api.tomba.io/v1/enrich',
        'method': 'GET',
        'auth_type': 'header',
        'input_keys': ['email'],
    },
    'tomba.phone_finder': {
        'endpoint': 'https://api.tomba.io/v1/phone-finder',
        'method': 'GET',
        'auth_type': 'header',
        'input_keys': ['email'],
    },
    # CompanyEnrich integrations
    'companyenrich.enrich_company': {
        'endpoint': 'https://api.companyenrich.com/companies/enrich',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'Authorization',
        'auth_prefix': 'Bearer ',
        'input_keys': ['domain'],
    },
    'companyenrich.people_search': {
        'endpoint': 'https://api.companyenrich.com/people/search',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'Authorization',
        'auth_prefix': 'Bearer ',
        'input_keys': ['domain', 'position_query'],
    },
    'companyenrich.similar_companies': {
        'endpoint': 'https://api.companyenrich.com/companies/similar/preview',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'Authorization',
        'auth_prefix': 'Bearer ',
        'input_keys': ['domain'],
    },
    # TheCompaniesAPI integrations
    'thecompaniesapi.enrich_company': {
        'endpoint': 'https://api.thecompaniesapi.com/v1/companies',
        'method': 'GET',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['domain'],
    },
    # SimilarTech integrations
    'similartech.get_technologies': {
        'endpoint': 'https://api.similartech.com/v1/site/',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'x-api-key',
        'input_keys': ['domain'],
        'url_append_input': 'domain',
        'url_suffix': '/technologies',
    },
    # Diffbot integrations
    'diffbot.enhance_company': {
        'endpoint': 'https://kg.diffbot.com/kg/v3/enhance',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'token',
        'input_keys': ['domain'],
    },
    'diffbot.extract_article': {
        'endpoint': 'https://api.diffbot.com/v3/article',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'token',
        'input_keys': ['url'],
    },
    # IPQualityScore integrations
    'ipqualityscore.phone_fraud_score': {
        'endpoint': 'https://ipqualityscore.com/api/json/phone/',
        'method': 'GET',
        'auth_type': 'url_path',
        'input_keys': ['phone'],
    },
    'ipqualityscore.email_fraud_score': {
        'endpoint': 'https://ipqualityscore.com/api/json/email/',
        'method': 'GET',
        'auth_type': 'url_path',
        'input_keys': ['email'],
    },
    # Sendspark integrations
    'sendspark.create_video': {
        'endpoint': 'https://api.sendspark.com/v1/videos/personalize',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['first_name', 'company_name', 'template_id'],
    },
    # ScrapingBee integrations
    'scrapingbee.scrape_url': {
        'endpoint': 'https://app.scrapingbee.com/api/v1/',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'api_key',
        'input_keys': ['url'],
    },
    # Apify integrations
    'apify.google_maps_scraper': {
        'endpoint': 'https://api.apify.com/v2/acts/nwua9Gu5YrADL7ZDj/runs',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['search_query'],
    },
    # ScrapingDog integrations
    'scrapingdog.scrape_url': {
        'endpoint': 'https://api.scrapingdog.com/scrape',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'api_key',
        'input_keys': ['url'],
    },
    'scrapingdog.google_search': {
        'endpoint': 'https://api.scrapingdog.com/google',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'api_key',
        'input_keys': ['query'],
    },
    # MailReach integrations
    'mailreach.check_deliverability': {
        'endpoint': 'https://api.mailreach.co/api/v1/email/check',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['email'],
    },
    # Clearout integrations
    'clearout.verify_email': {
        'endpoint': 'https://api.clearout.io/v2/email_verify/instant',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['email'],
    },
    # Emailrep integrations
    'emailrep.check_reputation': {
        'endpoint': 'https://emailrep.io/',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'Key',
        'input_keys': ['email'],
        'url_append_input': 'email',
    },
    # Enrow integrations
    'enrow.find_email': {
        'endpoint': 'https://api.enrow.io/v1/find-email',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['first_name', 'last_name', 'domain'],
    },
    # FindyMail integrations
    'findymail.find_email': {
        'endpoint': 'https://app.findymail.com/api/search/name',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['first_name', 'last_name', 'domain'],
    },
    # Dropcontact integrations
    'dropcontact.enrich_contact': {
        'endpoint': 'https://api.dropcontact.io/batch',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'X-Access-Token',
        'input_keys': ['first_name', 'last_name', 'company'],
    },
    # Hunter integrations
    'hunter.find_email': {
        'endpoint': 'https://api.hunter.io/v2/email-finder',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'api_key',
        'input_keys': ['first_name', 'last_name', 'domain'],
    },
    'hunter.verify_email': {
        'endpoint': 'https://api.hunter.io/v2/email-verifier',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'api_key',
        'input_keys': ['email'],
    },
    'hunter.domain_search': {
        'endpoint': 'https://api.hunter.io/v2/domain-search',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'api_key',
        'input_keys': ['domain'],
    },
    # Snov.io integrations
    'snov.find_email': {
        'endpoint': 'https://api.snov.io/v1/get-emails-from-names',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['first_name', 'last_name', 'domain'],
    },
    'snov.verify_email': {
        'endpoint': 'https://api.snov.io/v1/get-emails-verification-status',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['email'],
    },
    'snov.get_prospects_by_domain': {
        'endpoint': 'https://api.snov.io/v2/domain-emails-with-info',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['domain'],
    },
    # VoilaNorbert integrations
    'voilanorbert.find_email': {
        'endpoint': 'https://api.voilanorbert.com/2018-01-08/search/new',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['name', 'domain'],
    },
    'voilanorbert.verify_email': {
        'endpoint': 'https://api.voilanorbert.com/2018-01-08/verify/new',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['email'],
    },
    # Anymail Finder integrations
    'anymailfinder.find_email': {
        'endpoint': 'https://api.anymailfinder.com/v5.0/search/person.json',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['full_name', 'domain'],
    },
    # GetProspect integrations
    'getprospect.find_email': {
        'endpoint': 'https://api.getprospect.com/public/v1/email/find',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'apiKey',
        'input_keys': ['first_name', 'last_name', 'domain'],
    },
    # LeadMagic integrations
    'leadmagic.enrich_email': {
        'endpoint': 'https://api.leadmagic.io/email-finder',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'X-API-Key',
        'input_keys': ['first_name', 'last_name', 'domain'],
    },
    'leadmagic.enrich_phone': {
        'endpoint': 'https://api.leadmagic.io/phone-finder',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'X-API-Key',
        'input_keys': ['first_name', 'last_name', 'domain'],
    },
    # Kaspr integrations
    'kaspr.find_email': {
        'endpoint': 'https://api.kaspr.io/v1/email-finder',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'X-API-Key',
        'input_keys': ['first_name', 'last_name', 'domain'],
    },
    'kaspr.find_phone': {
        'endpoint': 'https://api.kaspr.io/v1/phone-finder',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'X-API-Key',
        'input_keys': ['first_name', 'last_name', 'domain'],
    },
    # Lusha integrations
    'lusha.find_contact': {
        'endpoint': 'https://api.lusha.com/person',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'api_key',
        'input_keys': ['first_name', 'last_name', 'company'],
    },
    'lusha.enrich_company': {
        'endpoint': 'https://api.lusha.com/company',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'api_key',
        'input_keys': ['domain'],
    },
    # SecurityTrails integrations
    'securitytrails.whois_lookup': {
        'endpoint': 'https://api.securitytrails.com/v1/domain/',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'APIKEY',
        'input_keys': ['domain'],
        'url_append_input': 'domain',
    },
    'securitytrails.dns_lookup': {
        'endpoint': 'https://api.securitytrails.com/v1/domain/',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'APIKEY',
        'input_keys': ['domain'],
        'url_append_input': 'domain',
    },
    'securitytrails.list_subdomains': {
        'endpoint': 'https://api.securitytrails.com/v1/domain/',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'APIKEY',
        'input_keys': ['domain'],
        'url_append_input': 'domain',
        'url_suffix': '/subdomains',
    },
    # WhoisXML API integrations
    'whoisxmlapi.whois_lookup': {
        'endpoint': 'https://www.whoisxmlapi.com/whoisserver/WhoisService',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'apiKey',
        'input_keys': ['domain'],
    },
    'whoisxmlapi.dns_lookup': {
        'endpoint': 'https://www.whoisxmlapi.com/whoisserver/DNSService',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'apiKey',
        'input_keys': ['domain', 'type'],
    },
    # DomainTools integrations
    'domaintools.whois_lookup': {
        'endpoint': 'https://api.domaintools.com/v1/',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'api_key',
        'input_keys': ['domain'],
        'url_append_input': 'domain',
        'url_suffix': '/whois/parsed',
    },
    # Lob integrations
    'lob.validate_address': {
        'endpoint': 'https://api.lob.com/v1/us_verifications',
        'method': 'POST',
        'auth_type': 'basic',
        'input_keys': ['address_line1', 'city', 'state', 'zip_code'],
    },
    'lob.send_postcard': {
        'endpoint': 'https://api.lob.com/v1/postcards',
        'method': 'POST',
        'auth_type': 'basic',
        'input_keys': ['to_name', 'to_address', 'message'],
    },
    # PostGrid integrations
    'postgrid.validate_address': {
        'endpoint': 'https://api.postgrid.com/print-mail/v1/addver/verifications',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'x-api-key',
        'input_keys': ['address_line1', 'city', 'province_or_state', 'postal_or_zip', 'country'],
    },
    'postgrid.send_letter': {
        'endpoint': 'https://api.postgrid.com/print-mail/v1/letters',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'x-api-key',
        'input_keys': ['to_name', 'to_address', 'html_content'],
    },
    # Smarty integrations
    'smarty.validate_address': {
        'endpoint': 'https://us-street.api.smarty.com/street-address',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'auth-token',
        'input_keys': ['street', 'city', 'state'],
    },
    'smarty.geocode_address': {
        'endpoint': 'https://us-street.api.smarty.com/street-address',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'auth-token',
        'input_keys': ['street', 'city', 'state'],
    },
    # Handwrytten integrations
    'handwrytten.send_handwritten_note': {
        'endpoint': 'https://api.handwrytten.com/v1/orders',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['recipient_name', 'recipient_address', 'message', 'card_id'],
    },
    # Instantly integrations
    'instantly.add_lead_to_campaign': {
        'endpoint': 'https://api.instantly.ai/api/v1/lead/add',
        'method': 'POST',
        'auth_type': 'query_param',
        'auth_param': 'api_key',
        'input_keys': ['campaign_id', 'email', 'first_name', 'last_name', 'company_name'],
    },
    # Lemlist integrations
    'lemlist.add_lead_to_campaign': {
        'endpoint': 'https://api.lemlist.com/api/campaigns/',
        'method': 'POST',
        'auth_type': 'basic',
        'input_keys': ['campaign_id', 'email', 'first_name', 'last_name', 'company_name'],
    },
    # Woodpecker integrations
    'woodpecker.add_lead_to_campaign': {
        'endpoint': 'https://api.woodpecker.co/rest/v1/add_prospects_campaign',
        'method': 'POST',
        'auth_type': 'basic',
        'input_keys': ['campaign_id', 'email', 'first_name', 'last_name', 'company'],
    },
    # SmartLead integrations
    'smartlead.add_lead_to_campaign': {
        'endpoint': 'https://server.smartlead.ai/api/v1/campaigns/',
        'method': 'POST',
        'auth_type': 'query_param',
        'auth_param': 'api_key',
        'input_keys': ['campaign_id', 'email', 'first_name', 'last_name', 'company_name'],
    },
    # Crunchbase integrations
    'crunchbase.get_funding_rounds': {
        'endpoint': 'https://api.crunchbase.com/api/v4/entities/organizations/',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'user_key',
        'input_keys': ['entity_id'],
        'url_append_input': 'entity_id',
    },
    'crunchbase.search_companies': {
        'endpoint': 'https://api.crunchbase.com/api/v4/searches/organizations',
        'method': 'POST',
        'auth_type': 'query_param',
        'auth_param': 'user_key',
        'input_keys': ['query'],
    },
    # OpenCorporates integrations
    'opencorporates.search_company': {
        'endpoint': 'https://api.opencorporates.com/v0.4/companies/search',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'api_token',
        'input_keys': ['q'],
    },
    'opencorporates.get_company_filings': {
        'endpoint': 'https://api.opencorporates.com/v0.4/companies/',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'api_token',
        'input_keys': ['jurisdiction_code', 'company_number'],
    },
    # Tracxn integrations
    'tracxn.get_company_data': {
        'endpoint': 'https://tracxn.com/api/2.2/companies',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'accessToken',
        'input_keys': ['domain'],
    },
    # Dealroom integrations
    'dealroom.get_company_data': {
        'endpoint': 'https://api.dealroom.co/api/v2/companies',
        'method': 'GET',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['domain'],
    },
    # PhantomBuster integrations
    'phantombuster.scrape_profile': {
        'endpoint': 'https://api.phantombuster.com/api/v2/agents/launch',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'X-Phantombuster-Key',
        'input_keys': ['profile_url', 'phantom_id'],
    },
    'phantombuster.run_phantom': {
        'endpoint': 'https://api.phantombuster.com/api/v2/agents/launch',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'X-Phantombuster-Key',
        'input_keys': ['phantom_id', 'argument'],
    },
    # Tweetscout integrations
    'tweetscout.get_twitter_analytics': {
        'endpoint': 'https://api.tweetscout.io/v2/score/',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'ApiKey',
        'input_keys': ['handle'],
        'url_append_input': 'handle',
    },
    # SocialData integrations
    'socialdata.get_twitter_profile': {
        'endpoint': 'https://api.socialdata.tools/twitter/user/',
        'method': 'GET',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['username'],
        'url_append_input': 'username',
    },
    # Sendoso integrations
    'sendoso.send_gift': {
        'endpoint': 'https://api.sendoso.com/v2/sends',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['recipient_email', 'recipient_name', 'gift_type', 'message'],
    },
    # Reachdesk integrations
    'reachdesk.send_gift': {
        'endpoint': 'https://api.reachdesk.com/v1/sends',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['recipient_email', 'recipient_name', 'gift_id', 'message'],
    },
    # Alyce integrations
    'alyce.send_gift': {
        'endpoint': 'https://api.alyce.com/v1/gifts',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['recipient_email', 'recipient_name', 'gift_id', 'message'],
    },
    # Tye integrations
    'tye.detect_duplicates': {
        'endpoint': 'https://api.tye.io/v1/duplicates',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['email', 'name', 'company'],
    },
    # NeverBounce integrations
    'neverbounce.bulk_verify_email': {
        'endpoint': 'https://api.neverbounce.com/v4/single/check',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'key',
        'input_keys': ['email'],
    },
    # BriteVerify integrations
    'briteverify.verify_email': {
        'endpoint': 'https://bpi.briteverify.com/api/public/v1/fullverify',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'ApiKey',
        'input_keys': ['email'],
    },
    # G2 integrations
    'g2.get_company_reviews': {
        'endpoint': 'https://data.g2.com/api/v1/products',
        'method': 'GET',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['product_name'],
    },
    # Trustpilot integrations
    'trustpilot.get_business_reviews': {
        'endpoint': 'https://api.trustpilot.com/v1/business-units/find',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'apikey',
        'input_keys': ['domain'],
    },
    # Birdeye integrations
    'birdeye.get_reviews': {
        'endpoint': 'https://api.birdeye.com/resources/v1/review/businessId/',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'api_key',
        'input_keys': ['business_id', 'source'],
    },
    # Coresignal integrations
    'coresignal.get_company_employees': {
        'endpoint': 'https://api.coresignal.com/cdapi/v1/linkedin/company/search/filter',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['domain'],
    },
    'coresignal.search_companies': {
        'endpoint': 'https://api.coresignal.com/cdapi/v1/linkedin/company/search/filter',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['query', 'size'],
    },
    # Adzuna integrations
    'adzuna.search_jobs': {
        'endpoint': 'https://api.adzuna.com/v1/api/jobs/',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'app_id',
        'input_keys': ['what', 'where', 'country'],
    },
    # Arbeitnow integrations
    'arbeitnow.search_jobs': {
        'endpoint': 'https://www.arbeitnow.com/api/job-board-api',
        'method': 'GET',
        'auth_type': 'none',
        'input_keys': ['query'],
    },
    # People Data Labs integrations
    'peopledatalabs.enrich_person': {
        'endpoint': 'https://api.peopledatalabs.com/v5/person/enrich',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'X-Api-Key',
        'input_keys': ['email', 'name', 'company'],
    },
    'peopledatalabs.search_people': {
        'endpoint': 'https://api.peopledatalabs.com/v5/person/search',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'X-Api-Key',
        'input_keys': ['query'],
    },
    # Fixer integrations
    'fixer.convert_currency': {
        'endpoint': 'https://data.fixer.io/api/convert',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'access_key',
        'input_keys': ['from', 'to', 'amount'],
    },
    'fixer.get_exchange_rates': {
        'endpoint': 'https://data.fixer.io/api/latest',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'access_key',
        'input_keys': ['base', 'symbols'],
    },
    # ExchangeRate-API integrations
    'exchangerateapi.convert_currency': {
        'endpoint': 'https://v6.exchangerate-api.com/v6/',
        'method': 'GET',
        'auth_type': 'url_path',
        'input_keys': ['from', 'to', 'amount'],
    },
    # Open Exchange Rates integrations
    'openexchangerates.get_exchange_rates': {
        'endpoint': 'https://openexchangerates.org/api/latest.json',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'app_id',
        'input_keys': ['base', 'symbols'],
    },
    # ScreenshotOne integrations
    'screenshotone.capture_screenshot': {
        'endpoint': 'https://api.screenshotone.com/take',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'access_key',
        'input_keys': ['url', 'full_page', 'format'],
    },
    # Urlbox integrations
    'urlbox.capture_screenshot': {
        'endpoint': 'https://api.urlbox.io/v1/',
        'method': 'GET',
        'auth_type': 'url_path',
        'input_keys': ['url', 'width', 'height', 'format'],
    },
    # Screenshotlayer integrations
    'screenshotlayer.capture_screenshot': {
        'endpoint': 'https://api.screenshotlayer.com/api/capture',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'access_key',
        'input_keys': ['url', 'viewport', 'format'],
    },
    # Textmagic integrations
    'textmagic.send_sms': {
        'endpoint': 'https://rest.textmagic.com/api/v2/messages',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'X-TM-Key',
        'input_keys': ['phone', 'text'],
    },
    # ClickSend integrations
    'clicksend.send_sms': {
        'endpoint': 'https://rest.clicksend.com/v3/sms/send',
        'method': 'POST',
        'auth_type': 'basic',
        'input_keys': ['to', 'body', 'from'],
    },
    # MessageBird integrations
    'messagebird.send_sms': {
        'endpoint': 'https://rest.messagebird.com/messages',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'Authorization',
        'input_keys': ['recipients', 'body', 'originator'],
    },
    'messagebird.send_whatsapp': {
        'endpoint': 'https://conversations.messagebird.com/v1/send',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'Authorization',
        'input_keys': ['to', 'text', 'channel_id'],
    },
    # ReverseContact integrations
    'reversecontact.reverse_email_lookup': {
        'endpoint': 'https://api.reversecontact.com/enrichment',
        'method': 'GET',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['email'],
    },
    # Datagma integrations
    'datagma.enrich_contact': {
        'endpoint': 'https://gateway.datagma.net/api/ingress/v3/full',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'apiId',
        'input_keys': ['data'],
    },
    # PredictLeads integrations
    'predictleads.get_hiring_signals': {
        'endpoint': 'https://predictleads.com/api/v2/companies/',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'X-Api-Token',
        'input_keys': ['domain'],
        'url_append_input': 'domain',
        'url_suffix': '/job_openings',
    },
    'predictleads.get_company_signals': {
        'endpoint': 'https://predictleads.com/api/v2/companies/',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'X-Api-Token',
        'input_keys': ['domain'],
        'url_append_input': 'domain',
        'url_suffix': '/signals',
    },
    # BrandFetch integrations
    'brandfetch.get_brand_assets': {
        'endpoint': 'https://api.brandfetch.io/v2/brands/',
        'method': 'GET',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['domain'],
        'url_append_input': 'domain',
    },
    # Proxycurl integrations
    'proxycurl.get_profile': {
        'endpoint': 'https://nubela.co/proxycurl/api/v2/linkedin',
        'method': 'GET',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['url'],
    },
    'proxycurl.get_company': {
        'endpoint': 'https://nubela.co/proxycurl/api/linkedin/company',
        'method': 'GET',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['url'],
    },
    # Humanlinker integrations
    'humanlinker.generate_icebreaker': {
        'endpoint': 'https://api.humanlinker.com/v1/generate/icebreaker',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'x-api-key',
        'input_keys': ['linkedin_url', 'first_name', 'last_name', 'company_name', 'job_title'],
    },
    # Abstract API integrations
    'abstractapi.validate_email': {
        'endpoint': 'https://emailvalidation.abstractapi.com/v1/',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'api_key',
        'input_keys': ['email'],
    },
    'abstractapi.geolocate_ip': {
        'endpoint': 'https://ipgeolocation.abstractapi.com/v1/',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'api_key',
        'input_keys': ['ip_address'],
    },
    'abstractapi.validate_vat': {
        'endpoint': 'https://vat.abstractapi.com/v1/validate/',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'api_key',
        'input_keys': ['vat_number'],
    },
    # Hyperise integrations
    'hyperise.create_personalized_image': {
        'endpoint': 'https://app.hyperise.io/api/v1/image/render',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['first_name', 'last_name', 'company_name', 'job_title', 'website'],
    },
    # Numverify integrations
    'numverify.validate_phone': {
        'endpoint': 'https://api.apilayer.com/number_verification/validate',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'apikey',
        'input_keys': ['number', 'country_code'],
    },
    # Wappalyzer integrations
    'wappalyzer.lookup': {
        'endpoint': 'https://api.wappalyzer.com/v2/lookup/',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'x-api-key',
        'input_keys': ['url'],
    },
    # Piloterr integrations
    'piloterr.email_finder': {
        'endpoint': 'https://piloterr.com/api/v2/email/finder',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'x-api-key',
        'input_keys': ['query', 'company_domain', 'company_name'],
    },
    'piloterr.linkedin_profile': {
        'endpoint': 'https://piloterr.com/api/v2/linkedin/profile',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'x-api-key',
        'input_keys': ['query'],
    },
    'piloterr.linkedin_company': {
        'endpoint': 'https://piloterr.com/api/v2/linkedin/company',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'x-api-key',
        'input_keys': ['query'],
    },
    # Serper.dev integrations
    'serperdev.google_search': {
        'endpoint': 'https://google.serper.dev/search',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'X-API-KEY',
        'input_keys': ['q', 'gl', 'num'],
    },
    # SerpAPI integrations
    'serpapi.google_search': {
        'endpoint': 'https://serpapi.com/search',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'api_key',
        'input_keys': ['q', 'location', 'num'],
    },
    # ipinfo.io integrations
    'ipinfo.geolocate_ip': {
        'endpoint': 'https://ipinfo.io/',
        'method': 'GET',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['ip'],
    },
    # ip-api.com integrations
    'ipapi.geolocate_ip': {
        'endpoint': 'http://ip-api.com/json/',
        'method': 'GET',
        'auth_type': 'none',
        'input_keys': ['ip'],
    },
    # IP2Location integrations
    'ip2location.geolocate_ip': {
        'endpoint': 'https://api.ip2location.io/',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'key',
        'input_keys': ['ip'],
    },
    # Kickbox integrations
    'kickbox.verify_email': {
        'endpoint': 'https://api.kickbox.com/v2/verify',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'apikey',
        'input_keys': ['email'],
    },
    # Emailable integrations
    'emailable.verify_email': {
        'endpoint': 'https://api.emailable.com/v1/verify',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'api_key',
        'input_keys': ['email'],
    },
    # DeBounce integrations
    'debounce.verify_email': {
        'endpoint': 'https://api.debounce.io/v1/',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'api',
        'input_keys': ['email'],
    },
    # MillionVerifier integrations
    'millionverifier.verify_email': {
        'endpoint': 'https://api.millionverifier.com/api/v3/',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'api',
        'input_keys': ['email'],
    },
    # EmailListVerify integrations
    'emaillistverify.verify_email': {
        'endpoint': 'https://apps.emaillistverify.com/api/verifyEmail',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'secret',
        'input_keys': ['email'],
    },
    # BuiltWith integrations
    'builtwith.get_tech_stack': {
        'endpoint': 'https://api.builtwith.com/v21/api.json',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'KEY',
        'input_keys': ['domain'],
    },
    # Bannerbear integrations
    'bannerbear.create_image': {
        'endpoint': 'https://api.bannerbear.com/v2/images',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['template', 'modifications'],
    },
    # PDF.co integrations
    'pdfco.html_to_pdf': {
        'endpoint': 'https://api.pdf.co/v1/pdf/convert/from/url',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'x-api-key',
        'input_keys': ['url', 'name'],
    },
    # Resend integrations
    'resend.send_email': {
        'endpoint': 'https://api.resend.com/emails',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['from', 'to', 'subject', 'html'],
    },
    # SendGrid integrations
    'sendgrid.send_email': {
        'endpoint': 'https://api.sendgrid.com/v3/mail/send',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['from_email', 'to_email', 'subject', 'html_content'],
    },
    # Mailgun integrations
    'mailgun.send_email': {
        'endpoint': 'https://api.mailgun.net/v3/',
        'method': 'POST',
        'auth_type': 'basic',
        'input_keys': ['domain', 'from', 'to', 'subject', 'html'],
    },
    # Postmark integrations
    'postmark.send_email': {
        'endpoint': 'https://api.postmarkapp.com/email',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'X-Postmark-Server-Token',
        'input_keys': ['From', 'To', 'Subject', 'HtmlBody'],
    },
    # Apollo.io integrations
    'apollo.enrich_person': {
        'endpoint': 'https://api.apollo.io/api/v1/people/match',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'X-Api-Key',
        'input_keys': ['email'],
    },
    'apollo.search_people': {
        'endpoint': 'https://api.apollo.io/api/v1/mixed_people/search',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'X-Api-Key',
        'input_keys': ['person_titles', 'q_organization_domains', 'person_locations'],
    },
    # RocketReach integrations
    'rocketreach.lookup_person': {
        'endpoint': 'https://api.rocketreach.co/v2/api/lookupProfile',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'Api-Key',
        'input_keys': ['name', 'current_employer'],
    },
    # FullContact integrations
    'fullcontact.enrich_person': {
        'endpoint': 'https://api.fullcontact.com/v3/person.enrich',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['email'],
    },
    'fullcontact.enrich_company': {
        'endpoint': 'https://api.fullcontact.com/v3/company.enrich',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['domain'],
    },
    # Icypeas integrations
    'icypeas.find_email': {
        'endpoint': 'https://app.icypeas.com/api/email-search',
        'method': 'POST',
        'auth_type': 'bearer',
        'auth_header': 'Authorization',
        'input_keys': ['first_name', 'last_name', 'domain'],
    },
    # Skrapp.io integrations
    'skrapp.find_email': {
        'endpoint': 'https://api.skrapp.io/api/v2/find',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'X-Access-Key',
        'input_keys': ['first_name', 'last_name', 'domain'],
    },
    # PageSpeed Insights integrations
    'pagespeed.analyze_url': {
        'endpoint': 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed',
        'method': 'GET',
        'auth_type': 'query_param',
        'auth_param': 'key',
        'input_keys': ['url', 'strategy'],
    },
    # VirusTotal integrations
    'virustotal.scan_url': {
        'endpoint': 'https://www.virustotal.com/api/v3/urls',
        'method': 'POST',
        'auth_type': 'header',
        'auth_header': 'x-apikey',
        'input_keys': ['url'],
    },
    'virustotal.get_domain_report': {
        'endpoint': 'https://www.virustotal.com/api/v3/domains/',
        'method': 'GET',
        'auth_type': 'header',
        'auth_header': 'x-apikey',
        'input_keys': ['domain'],
    },
    # Google Slides integrations
    'google_slides.create_presentation': {
        'provider': 'google_slides',
        'auth_type': 'oauth',
        'dynamic_inputs': True,  # Placeholders extracted at runtime
        'input_keys': ['_template_id', '_folder_id', '_title'],  # Core inputs
    },
    # Google Sheets integrations (OAuth)
    'google_sheets.lookup_row': {
        'provider': 'google_sheets',
        'auth_type': 'oauth',
        'input_keys': ['spreadsheet_id', 'sheet_name', 'search_column', 'search_value'],
    },
    'google_sheets.append_row': {
        'provider': 'google_sheets',
        'auth_type': 'oauth',
        'input_keys': ['spreadsheet_id', 'sheet_name', 'row_data'],
    },
    'google_sheets.update_row': {
        'provider': 'google_sheets',
        'auth_type': 'oauth',
        'input_keys': ['spreadsheet_id', 'sheet_name', 'search_column', 'search_value', 'update_data'],
    },
    # Gmail integrations (OAuth)
    'gmail.send_email': {
        'provider': 'gmail',
        'auth_type': 'oauth',
        'input_keys': ['to', 'subject', 'body', 'cc'],
    },
    # HubSpot integrations (OAuth)
    'hubspot.lookup_contact': {
        'provider': 'hubspot',
        'auth_type': 'oauth',
        'input_keys': ['email'],
    },
    'hubspot.create_contact': {
        'provider': 'hubspot',
        'auth_type': 'oauth',
        'input_keys': ['email', 'firstname', 'lastname', 'company', 'phone', 'jobtitle'],
    },
    'hubspot.update_contact': {
        'provider': 'hubspot',
        'auth_type': 'oauth',
        'input_keys': ['email', 'properties'],
    },
    'hubspot.lookup_company': {
        'provider': 'hubspot',
        'auth_type': 'oauth',
        'input_keys': ['domain'],
    },
    # Slack integrations (OAuth)
    'slack.send_message': {
        'provider': 'slack',
        'auth_type': 'oauth',
        'input_keys': ['channel', 'text'],
    },
    'slack.send_dm': {
        'provider': 'slack',
        'auth_type': 'oauth',
        'input_keys': ['user_email', 'text'],
    },
}


class IntegrationService:
    """
    Service for executing integration API requests
    """
    
    def __init__(self):
        self.client = httpx.AsyncClient(timeout=30.0)
        self.google_slides_service = GoogleSlidesService()
        self.google_oauth_service = GoogleOAuthService()
        self.hubspot_oauth_service = get_hubspot_oauth_service()
        self.slack_oauth_service = get_slack_oauth_service()
    
    async def close(self):
        """Close the HTTP client"""
        await self.client.aclose()
    
    def _resolve_input_value(
        self,
        mapping: Dict[str, Any],
        row_data: Dict[str, Any]
    ) -> Optional[str]:
        """
        Resolve an input value from row data using the mapping.
        
        Args:
            mapping: Input mapping with columnKey and optional path
            row_data: Row data dictionary
            
        Returns:
            Resolved value as string, or None if not found
        """
        # Guard against None or non-dict mapping
        if mapping is None or not isinstance(mapping, dict):
            return None
        
        # Guard against None or non-dict row_data
        if row_data is None or not isinstance(row_data, dict):
            return None
        
        column_key = mapping.get('columnKey')
        if not column_key:
            return None
        
        # Get the column value
        value = row_data.get(column_key)
        if value is None:
            return None
        
        # Unwrap { value, sources } wrapper if present
        if isinstance(value, dict) and 'value' in value:
            value = value['value']
        
        # Handle nested path if specified
        path = mapping.get('path')
        if path and value is not None:
            path_parts = path.split('.')
            for part in path_parts:
                if isinstance(value, dict):
                    value = value.get(part)
                elif isinstance(value, list):
                    try:
                        idx = int(part)
                        value = value[idx] if 0 <= idx < len(value) else None
                    except (ValueError, IndexError):
                        value = None
                else:
                    value = None
                
                if value is None:
                    break
                
                # Unwrap nested { value, sources } if present
                if isinstance(value, dict) and 'value' in value:
                    value = value['value']
        
        # Convert to string
        if value is None:
            return None
        
        return str(value)
    
    async def execute_integration(
        self,
        integration_key: str,
        input_mappings: Dict[str, Dict[str, Any]],
        row_data: Dict[str, Any],
        api_key: str
    ) -> Dict[str, Any]:
        """
        Execute an integration API request.
        
        Args:
            integration_key: Integration key (e.g., "prospeo.find_email")
            input_mappings: Input mappings from integration config
            row_data: Row data dictionary
            api_key: Decrypted API key for the integration
            
        Returns:
            API response as dictionary
        """
        if input_mappings is None:
            input_mappings = {}
        if row_data is None:
            row_data = {}

        if not isinstance(input_mappings, dict):
            raise IntegrationError('inputMappings must be an object')
        if not isinstance(row_data, dict):
            raise IntegrationError('rowData must be an object')

        # Get integration definition
        integration = INTEGRATIONS.get(integration_key)
        if not integration:
            raise IntegrationError(f"Unknown integration: {integration_key}")
        
        # Resolve input values
        resolved_inputs = {}
        logger.info(f"Resolving {len(integration['input_keys'])} inputs for {integration_key}...")
        
        for input_key in integration['input_keys']:
            mapping = input_mappings.get(input_key)
            if mapping:
                value = self._resolve_input_value(mapping, row_data)
                if value:
                    resolved_inputs[input_key] = value
                    logger.info(f"  ✓ {input_key} -> '{value[:50]}...' (from column {mapping.get('columnKey')})" if len(value) > 50 else f"  ✓ {input_key} -> '{value}' (from column {mapping.get('columnKey')})")
                else:
                    logger.info(f"  ✗ {input_key} -> None (mapping present but value not found)")
            else:
                logger.info(f"  ✗ {input_key} -> None (no mapping)")
        
        logger.info(f"Resolved {len(resolved_inputs)}/{len(integration['input_keys'])} inputs for {integration_key}")
        
        # Execute provider-specific handler
        provider = integration_key.split('.')[0]
        
        if provider == 'prospeo':
            return await self._execute_prospeo(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'zerobounce':
            return await self._execute_zerobounce(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'tomba':
            return await self._execute_tomba(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'companyenrich':
            return await self._execute_companyenrich(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'thecompaniesapi':
            return await self._execute_thecompaniesapi(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'similartech':
            return await self._execute_similartech(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'diffbot':
            return await self._execute_diffbot(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'ipqualityscore':
            return await self._execute_ipqualityscore(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'sendspark':
            return await self._execute_sendspark(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'scrapingbee':
            return await self._execute_scrapingbee(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'apify':
            return await self._execute_apify(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'scrapingdog':
            return await self._execute_scrapingdog(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'mailreach':
            return await self._execute_mailreach(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'clearout':
            return await self._execute_clearout(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'emailrep':
            return await self._execute_emailrep(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'enrow':
            return await self._execute_enrow(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'findymail':
            return await self._execute_findymail(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'dropcontact':
            return await self._execute_dropcontact(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'hunter':
            return await self._execute_hunter(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'snov':
            return await self._execute_snov(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'voilanorbert':
            return await self._execute_voilanorbert(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'anymailfinder':
            return await self._execute_anymailfinder(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'getprospect':
            return await self._execute_getprospect(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'leadmagic':
            return await self._execute_leadmagic(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'kaspr':
            return await self._execute_kaspr(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'lusha':
            return await self._execute_lusha(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'securitytrails':
            return await self._execute_securitytrails(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'whoisxmlapi':
            return await self._execute_whoisxmlapi(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'domaintools':
            return await self._execute_domaintools(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'lob':
            return await self._execute_lob(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'postgrid':
            return await self._execute_postgrid(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'smarty':
            return await self._execute_smarty(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'handwrytten':
            return await self._execute_handwrytten(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'instantly':
            return await self._execute_instantly(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'lemlist':
            return await self._execute_lemlist(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'woodpecker':
            return await self._execute_woodpecker(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'smartlead':
            return await self._execute_smartlead(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'crunchbase':
            return await self._execute_crunchbase(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'opencorporates':
            return await self._execute_opencorporates(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'tracxn':
            return await self._execute_tracxn(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'dealroom':
            return await self._execute_dealroom(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'phantombuster':
            return await self._execute_phantombuster(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'tweetscout':
            return await self._execute_tweetscout(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'socialdata':
            return await self._execute_socialdata(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'sendoso':
            return await self._execute_sendoso(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'reachdesk':
            return await self._execute_reachdesk(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'alyce':
            return await self._execute_alyce(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'tye':
            return await self._execute_tye(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'neverbounce':
            return await self._execute_neverbounce(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'briteverify':
            return await self._execute_briteverify(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'g2':
            return await self._execute_g2(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'trustpilot':
            return await self._execute_trustpilot(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'birdeye':
            return await self._execute_birdeye(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'coresignal':
            return await self._execute_coresignal(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'adzuna':
            return await self._execute_adzuna(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'arbeitnow':
            return await self._execute_arbeitnow(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'peopledatalabs':
            return await self._execute_peopledatalabs(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'fixer':
            return await self._execute_fixer(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'exchangerateapi':
            return await self._execute_exchangerateapi(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'openexchangerates':
            return await self._execute_openexchangerates(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'screenshotone':
            return await self._execute_screenshotone(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'urlbox':
            return await self._execute_urlbox(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'screenshotlayer':
            return await self._execute_screenshotlayer(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'textmagic':
            return await self._execute_textmagic(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'clicksend':
            return await self._execute_clicksend(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'messagebird':
            return await self._execute_messagebird(
                integration_key=integration_key, integration=integration, inputs=resolved_inputs, api_key=api_key)
        elif provider == 'reversecontact':
            return await self._execute_reversecontact(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'datagma':
            return await self._execute_datagma(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'predictleads':
            return await self._execute_predictleads(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'brandfetch':
            return await self._execute_brandfetch(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'proxycurl':
            return await self._execute_proxycurl(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'humanlinker':
            return await self._execute_humanlinker(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'abstractapi':
            return await self._execute_abstractapi(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'hyperise':
            return await self._execute_hyperise(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'numverify':
            return await self._execute_numverify(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'wappalyzer':
            return await self._execute_wappalyzer(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'piloterr':
            return await self._execute_piloterr(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'serperdev':
            return await self._execute_serperdev(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'serpapi':
            return await self._execute_serpapi(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'ipinfo':
            return await self._execute_ipinfo(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'ipapi':
            return await self._execute_ipapi(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
            )
        elif provider == 'ip2location':
            return await self._execute_ip2location(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'kickbox':
            return await self._execute_kickbox(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'emailable':
            return await self._execute_emailable(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'debounce':
            return await self._execute_debounce(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'millionverifier':
            return await self._execute_millionverifier(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'emaillistverify':
            return await self._execute_emaillistverify(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'builtwith':
            return await self._execute_builtwith(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'bannerbear':
            return await self._execute_bannerbear(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'pdfco':
            return await self._execute_pdfco(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'resend':
            return await self._execute_resend(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'sendgrid':
            return await self._execute_sendgrid(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'mailgun':
            return await self._execute_mailgun(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'postmark':
            return await self._execute_postmark(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'apollo':
            return await self._execute_apollo(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'rocketreach':
            return await self._execute_rocketreach(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'fullcontact':
            return await self._execute_fullcontact(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'icypeas':
            return await self._execute_icypeas(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'skrapp':
            return await self._execute_skrapp(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'pagespeed':
            return await self._execute_pagespeed(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'virustotal':
            return await self._execute_virustotal(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'google_slides':
            # Google Slides uses OAuth, not API key
            # connection_id and user_id are passed via input_mappings metadata
            return await self._execute_google_slides(
                integration_key=integration_key,
                integration=integration,
                input_mappings=input_mappings,
                row_data=row_data
            )
        elif provider == 'google_sheets':
            return await self._execute_google_sheets(
                integration_key=integration_key,
                integration=integration,
                input_mappings=input_mappings,
                row_data=row_data
            )
        elif provider == 'gmail':
            return await self._execute_gmail(
                integration_key=integration_key,
                integration=integration,
                input_mappings=input_mappings,
                row_data=row_data
            )
        elif provider == 'hubspot':
            return await self._execute_hubspot(
                integration_key=integration_key,
                integration=integration,
                input_mappings=input_mappings,
                row_data=row_data
            )
        elif provider == 'slack':
            return await self._execute_slack(
                integration_key=integration_key,
                integration=integration,
                input_mappings=input_mappings,
                row_data=row_data
            )
        else:
            raise IntegrationError(f"Unknown provider: {provider}")
    
    async def _execute_prospeo(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """
        Execute a Prospeo API request.
        """
        endpoint = integration['endpoint']
        method = integration['method']
        auth_header = integration['auth_header']
        
        headers = {
            'Content-Type': 'application/json',
            auth_header: api_key,
        }
        
        # Build request body based on integration type
        body = {}
        
        if integration_key == 'prospeo.find_email':
            body = {
                'full_name': inputs.get('full_name', ''),
                'company': inputs.get('company', ''),
            }
        elif integration_key == 'prospeo.verify_email':
            body = {
                'email': inputs.get('email', ''),
            }
        elif integration_key == 'prospeo.domain_search':
            body = {
                'company': inputs.get('domain', ''),
            }
        elif integration_key == 'prospeo.linkedin_email':
            body = {
                'url': inputs.get('linkedin_url', ''),
            }
        
        logger.info(f"Prospeo API call: {method} {endpoint}")
        logger.info(f"Request body keys: {list(body.keys())}")
        
        try:
            if method == 'POST':
                response = await self.client.post(
                    endpoint,
                    headers=headers,
                    json=body
                )
            else:
                response = await self.client.get(
                    endpoint,
                    headers=headers,
                    params=body
                )
            
            # Check for rate limiting
            if response.status_code == 429:
                retry_after = response.headers.get('Retry-After', '60')
                raise RateLimitError(f"Rate limited by Prospeo. Retry after {retry_after}s")
            
            # Check for errors
            if response.status_code >= 400:
                error_text = response.text[:500]
                logger.error(f"Prospeo API error: {response.status_code} - {error_text}")
                raise IntegrationError(f"Prospeo API error: {response.status_code}")
            
            # Parse response
            result = response.json()
            logger.info(f"Prospeo response received, keys: {list(result.keys()) if isinstance(result, dict) else 'non-dict'}")
            
            return result
            
        except httpx.TimeoutException:
            raise IntegrationError("Prospeo API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"Prospeo API request failed: {str(e)}")
    
    async def _execute_zerobounce(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """
        Execute a ZeroBounce API request.
        ZeroBounce uses query parameter authentication.
        """
        endpoint = integration['endpoint']
        
        # Build query parameters - ZeroBounce uses api_key as query param
        params = {
            'api_key': api_key,
            'email': inputs.get('email', ''),
        }
        
        logger.info(f"ZeroBounce API call: GET {endpoint}")
        logger.info(f"Request params: email={params.get('email', '')[:30]}...")
        
        try:
            response = await self.client.get(
                endpoint,
                params=params
            )
            
            # Check for rate limiting
            if response.status_code == 429:
                retry_after = response.headers.get('Retry-After', '60')
                raise RateLimitError(f"Rate limited by ZeroBounce. Retry after {retry_after}s")
            
            # Check for errors
            if response.status_code >= 400:
                error_text = response.text[:500]
                logger.error(f"ZeroBounce API error: {response.status_code} - {error_text}")
                raise IntegrationError(f"ZeroBounce API error: {response.status_code}")
            
            # Parse response
            result = response.json()
            
            # Check for API-level errors (ZeroBounce returns 200 with error in body)
            if 'error' in result and result['error']:
                error_msg = result.get('error', 'Unknown error')
                logger.error(f"ZeroBounce API returned error: {error_msg}")
                raise IntegrationError(f"ZeroBounce error: {error_msg}")
            
            logger.info(f"ZeroBounce response received, status: {result.get('status', 'unknown')}")
            
            return result
            
        except httpx.TimeoutException:
            raise IntegrationError("ZeroBounce API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"ZeroBounce API request failed: {str(e)}")
    
    async def _execute_tomba(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """
        Execute a Tomba API request.
        Tomba uses dual-header auth: X-Tomba-Key and X-Tomba-Secret.
        The api_key is stored as "key:secret" and split here.
        """
        endpoint = integration['endpoint']

        # Parse dual auth: stored as "key:secret"
        if ':' in api_key:
            tomba_key, tomba_secret = api_key.split(':', 1)
        else:
            # Fallback: use as key only
            tomba_key = api_key
            tomba_secret = ''

        headers = {
            'X-Tomba-Key': tomba_key,
            'X-Tomba-Secret': tomba_secret,
        }

        # Build query params from inputs
        params = {}
        for key in integration['input_keys']:
            value = inputs.get(key, '')
            if value:
                params[key] = value

        # Email finder needs first_name/last_name split from full_name
        if integration_key == 'tomba.email_finder' and 'full_name' in params:
            full_name = params.pop('full_name')
            name_parts = full_name.strip().split(' ', 1)
            params['first_name'] = name_parts[0]
            params['last_name'] = name_parts[1] if len(name_parts) > 1 else ''

        logger.info(f"Tomba API call: GET {endpoint}")
        logger.info(f"Request params: {list(params.keys())}")

        try:
            response = await self.client.get(
                endpoint,
                headers=headers,
                params=params
            )

            # Check for rate limiting
            if response.status_code == 429:
                retry_after = response.headers.get('Retry-After', '60')
                raise RateLimitError(f"Rate limited by Tomba. Retry after {retry_after}s")

            # Check for errors
            if response.status_code >= 400:
                error_text = response.text[:500]
                logger.error(f"Tomba API error: {response.status_code} - {error_text}")
                raise IntegrationError(f"Tomba API error: {response.status_code}")

            # Parse response
            result = response.json()

            # Tomba wraps responses in a "data" key - unwrap for convenience
            if isinstance(result, dict) and 'data' in result:
                result = result['data']

            logger.info(f"Tomba response received for {integration_key}")

            return result

        except httpx.TimeoutException:
            raise IntegrationError("Tomba API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"Tomba API request failed: {str(e)}")

    async def _execute_companyenrich(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """
        Execute a CompanyEnrich API request.
        CompanyEnrich uses Bearer token authentication.
        """
        endpoint = integration['endpoint']
        prefix = integration.get('auth_prefix', 'Bearer ')
        method = integration['method']

        headers = {
            'Content-Type': 'application/json',
            'Authorization': f'{prefix}{api_key}',
        }

        logger.info(f"CompanyEnrich API call: {method} {endpoint}")
        logger.info(f"Integration: {integration_key}, inputs: {list(inputs.keys())}")

        try:
            if integration_key == 'companyenrich.enrich_company':
                # GET request with domain as query param
                response = await self.client.get(
                    endpoint,
                    headers=headers,
                    params={'domain': inputs.get('domain', '')}
                )

            elif integration_key == 'companyenrich.people_search':
                # POST request with search body
                body = {
                    'page': 1,
                    'pageSize': 10,
                    'domains': [inputs.get('domain', '')],
                }
                # Add optional position query filter
                position_query = inputs.get('position_query', '')
                if position_query:
                    body['positionQuery'] = [position_query]

                response = await self.client.post(
                    endpoint,
                    headers=headers,
                    json=body
                )

            elif integration_key == 'companyenrich.similar_companies':
                # POST request with domain list
                body = {
                    'domains': [inputs.get('domain', '')],
                }
                response = await self.client.post(
                    endpoint,
                    headers=headers,
                    json=body
                )

            else:
                raise IntegrationError(f"Unknown CompanyEnrich action: {integration_key}")

            # Check for rate limiting
            if response.status_code == 429:
                retry_after = response.headers.get('Retry-After', '60')
                raise RateLimitError(f"Rate limited by CompanyEnrich. Retry after {retry_after}s")

            # Handle not found (domain doesn't exist in their database)
            if response.status_code == 404:
                logger.info(f"CompanyEnrich: not found for {integration_key}")
                return {'error': 'Not found', 'domain': inputs.get('domain', '')}

            # Handle insufficient credits
            if response.status_code == 402:
                raise IntegrationError("CompanyEnrich: insufficient credits")

            # Check for other errors
            if response.status_code >= 400:
                error_text = response.text[:500]
                logger.error(f"CompanyEnrich API error: {response.status_code} - {error_text}")
                raise IntegrationError(f"CompanyEnrich API error: {response.status_code}")

            # Parse response
            result = response.json()
            logger.info(f"CompanyEnrich response received for {integration_key}")

            return result

        except httpx.TimeoutException:
            raise IntegrationError("CompanyEnrich API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"CompanyEnrich API request failed: {str(e)}")

    async def _execute_thecompaniesapi(self, integration_key, integration, inputs, api_key):
        """TheCompaniesAPI: company data + tech stack from domain."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}'}
        domain = inputs.get('domain', '')
        if not domain:
            raise IntegrationError("TheCompaniesAPI: domain is required")
        domain = domain.replace('https://', '').replace('http://', '').strip('/')
        params = {'domain': domain}
        logger.info(f"TheCompaniesAPI call: {endpoint} | domain={domain}")
        try:
            response = await self.client.get(endpoint, headers=headers, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by TheCompaniesAPI")
            if response.status_code in (401, 403): raise IntegrationError(f"TheCompaniesAPI auth failed ({response.status_code})")
            if response.status_code == 404: return {'error': 'Company not found', 'domain': domain}
            if response.status_code >= 400: raise IntegrationError(f"TheCompaniesAPI error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("TheCompaniesAPI timed out")
        except httpx.RequestError as e: raise IntegrationError(f"TheCompaniesAPI failed: {str(e)}")

    async def _execute_similartech(self, integration_key, integration, inputs, api_key):
        """SimilarTech: technology tracking. URL = /site/{domain}/technologies."""
        base_endpoint = integration['endpoint']
        url_suffix = integration.get('url_suffix', '')
        headers = {'x-api-key': api_key}
        domain = inputs.get('domain', '')
        if not domain:
            raise IntegrationError("SimilarTech: domain is required")
        domain = domain.replace('https://', '').replace('http://', '').strip('/')
        endpoint = f"{base_endpoint}{domain}{url_suffix}"
        logger.info(f"SimilarTech call: GET {endpoint}")
        try:
            response = await self.client.get(endpoint, headers=headers)
            if response.status_code == 429: raise RateLimitError("Rate limited by SimilarTech")
            if response.status_code in (401, 403): raise IntegrationError(f"SimilarTech auth failed ({response.status_code})")
            if response.status_code == 404: return {'error': 'Domain not found', 'domain': domain}
            if response.status_code >= 400: raise IntegrationError(f"SimilarTech error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("SimilarTech timed out")
        except httpx.RequestError as e: raise IntegrationError(f"SimilarTech failed: {str(e)}")

    async def _execute_diffbot(self, integration_key, integration, inputs, api_key):
        """Diffbot: Knowledge Graph enhance or article extraction. Auth via token query param."""
        endpoint = integration['endpoint']
        params = {'token': api_key}
        if 'enhance' in integration_key:
            domain = inputs.get('domain', '')
            if not domain: raise IntegrationError("Diffbot: domain is required")
            domain = domain.replace('https://', '').replace('http://', '').strip('/')
            params['type'] = 'Organization'
            params['url'] = f'https://{domain}'
        else:
            url = inputs.get('url', '')
            if not url: raise IntegrationError("Diffbot: URL is required")
            params['url'] = url
        logger.info(f"Diffbot call: GET {endpoint}")
        try:
            response = await self.client.get(endpoint, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by Diffbot")
            if response.status_code in (401, 403): raise IntegrationError(f"Diffbot auth failed ({response.status_code})")
            if response.status_code == 404: return {'error': 'Not found', 'inputs': inputs}
            if response.status_code >= 400: raise IntegrationError(f"Diffbot error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Diffbot timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Diffbot failed: {str(e)}")

    async def _execute_ipqualityscore(self, integration_key, integration, inputs, api_key):
        """IPQualityScore: fraud scoring. URL = /api/json/{type}/{api_key}/{value}."""
        base_endpoint = integration['endpoint']
        if 'phone' in integration_key:
            value = inputs.get('phone', '').replace(' ', '').replace('-', '').replace('+', '')
            if not value: raise IntegrationError("IPQualityScore: phone is required")
        else:
            value = inputs.get('email', '')
            if not value: raise IntegrationError("IPQualityScore: email is required")
        endpoint = f"{base_endpoint}{api_key}/{value}"
        logger.info(f"IPQualityScore call: GET (fraud score)")
        try:
            response = await self.client.get(endpoint)
            if response.status_code == 429: raise RateLimitError("Rate limited by IPQualityScore")
            if response.status_code in (401, 403): raise IntegrationError(f"IPQualityScore auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"IPQualityScore error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("IPQualityScore timed out")
        except httpx.RequestError as e: raise IntegrationError(f"IPQualityScore failed: {str(e)}")

    async def _execute_sendspark(self, integration_key, integration, inputs, api_key):
        """Sendspark: personalized video creation."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        first_name = inputs.get('first_name', '')
        if not first_name: raise IntegrationError("Sendspark: first_name is required")
        template_id = inputs.get('template_id', '')
        if not template_id: raise IntegrationError("Sendspark: template_id is required")
        payload = {'template_id': template_id, 'personalisation': {'first_name': first_name}}
        company = inputs.get('company_name', '')
        if company: payload['personalisation']['company_name'] = company
        logger.info(f"Sendspark call: POST {endpoint}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Sendspark")
            if response.status_code in (401, 403): raise IntegrationError(f"Sendspark auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Sendspark error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Sendspark timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Sendspark failed: {str(e)}")

    async def _execute_scrapingbee(self, integration_key, integration, inputs, api_key):
        """ScrapingBee: web scraping with JS rendering. Auth via api_key query param."""
        endpoint = integration['endpoint']
        url = inputs.get('url', '')
        if not url: raise IntegrationError("ScrapingBee: URL is required")
        params = {'api_key': api_key, 'url': url, 'render_js': 'true'}
        logger.info(f"ScrapingBee call: GET {endpoint} | URL: {url[:60]}")
        try:
            response = await self.client.get(endpoint, params=params, timeout=60.0)
            if response.status_code == 429: raise RateLimitError("Rate limited by ScrapingBee")
            if response.status_code in (401, 403): raise IntegrationError(f"ScrapingBee auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"ScrapingBee error: {response.status_code}")
            # ScrapingBee returns HTML by default
            content_type = response.headers.get('content-type', '')
            if 'json' in content_type:
                return response.json()
            return {'body': response.text[:10000], 'url': url, 'status_code': response.status_code}
        except httpx.TimeoutException: raise IntegrationError("ScrapingBee timed out")
        except httpx.RequestError as e: raise IntegrationError(f"ScrapingBee failed: {str(e)}")

    async def _execute_apify(self, integration_key, integration, inputs, api_key):
        """Apify: run a scraping actor (e.g. Google Maps)."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        search_query = inputs.get('search_query', '')
        if not search_query: raise IntegrationError("Apify: search_query is required")
        payload = {'searchStringsArray': [search_query], 'maxCrawledPlacesPerSearch': 20}
        logger.info(f"Apify call: POST {endpoint} | query: {search_query[:50]}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload, params={'waitForFinish': 120})
            if response.status_code == 429: raise RateLimitError("Rate limited by Apify")
            if response.status_code in (401, 403): raise IntegrationError(f"Apify auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Apify error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Apify timed out (scraping can take a while)")
        except httpx.RequestError as e: raise IntegrationError(f"Apify failed: {str(e)}")

    async def _execute_scrapingdog(self, integration_key, integration, inputs, api_key):
        """ScrapingDog: web scraping or Google SERP. Auth via api_key query param."""
        endpoint = integration['endpoint']
        params = {'api_key': api_key}
        if 'google' in integration_key:
            query = inputs.get('query', '')
            if not query: raise IntegrationError("ScrapingDog: query is required")
            params['query'] = query
        else:
            url = inputs.get('url', '')
            if not url: raise IntegrationError("ScrapingDog: URL is required")
            params['url'] = url
            params['dynamic'] = 'true'
        logger.info(f"ScrapingDog call: GET {endpoint}")
        try:
            response = await self.client.get(endpoint, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by ScrapingDog")
            if response.status_code in (401, 403): raise IntegrationError(f"ScrapingDog auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"ScrapingDog error: {response.status_code}")
            content_type = response.headers.get('content-type', '')
            if 'json' in content_type:
                return response.json()
            return {'body': response.text[:10000], 'status_code': response.status_code}
        except httpx.TimeoutException: raise IntegrationError("ScrapingDog timed out")
        except httpx.RequestError as e: raise IntegrationError(f"ScrapingDog failed: {str(e)}")

    async def _execute_mailreach(self, integration_key, integration, inputs, api_key):
        """MailReach: email deliverability score."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        email = inputs.get('email', '')
        if not email: raise IntegrationError("MailReach: email is required")
        payload = {'email': email}
        logger.info(f"MailReach call: POST {endpoint} | email: {email[:4]}***")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by MailReach")
            if response.status_code in (401, 403): raise IntegrationError(f"MailReach auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"MailReach error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("MailReach timed out")
        except httpx.RequestError as e: raise IntegrationError(f"MailReach failed: {str(e)}")

    async def _execute_clearout(self, integration_key, integration, inputs, api_key):
        """Clearout: email verification with catch-all detection."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        email = inputs.get('email', '')
        if not email: raise IntegrationError("Clearout: email is required")
        payload = {'email': email}
        logger.info(f"Clearout call: POST {endpoint} | email: {email[:4]}***")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Clearout")
            if response.status_code in (401, 403): raise IntegrationError(f"Clearout auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Clearout error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Clearout timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Clearout failed: {str(e)}")

    async def _execute_emailrep(self, integration_key, integration, inputs, api_key):
        """Emailrep.io: email reputation scoring. Email appended to URL path."""
        base_endpoint = integration['endpoint']
        headers = {'Key': api_key, 'User-Agent': 'blivz-enrichment/1.0'}
        email = inputs.get('email', '')
        if not email: raise IntegrationError("Emailrep: email is required")
        endpoint = f"{base_endpoint}{email}"
        logger.info(f"Emailrep call: GET {endpoint[:40]}***")
        try:
            response = await self.client.get(endpoint, headers=headers)
            if response.status_code == 429: raise RateLimitError("Rate limited by Emailrep")
            if response.status_code in (401, 403): raise IntegrationError(f"Emailrep auth failed ({response.status_code})")
            if response.status_code == 404: return {'error': 'Email not found', 'email': email}
            if response.status_code >= 400: raise IntegrationError(f"Emailrep error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Emailrep timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Emailrep failed: {str(e)}")

    async def _execute_enrow(self, integration_key, integration, inputs, api_key):
        """Enrow: high-accuracy email finder."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        first_name = inputs.get('first_name', '')
        last_name = inputs.get('last_name', '')
        domain = inputs.get('domain', '')
        if not first_name or not last_name or not domain:
            raise IntegrationError("Enrow: first_name, last_name, and domain are required")
        domain = domain.replace('https://', '').replace('http://', '').strip('/')
        payload = {'first_name': first_name, 'last_name': last_name, 'domain': domain}
        logger.info(f"Enrow call: POST {endpoint} | {first_name} {last_name} @ {domain}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Enrow")
            if response.status_code in (401, 403): raise IntegrationError(f"Enrow auth failed ({response.status_code})")
            if response.status_code == 404: return {'error': 'Email not found', 'inputs': inputs}
            if response.status_code >= 400: raise IntegrationError(f"Enrow error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Enrow timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Enrow failed: {str(e)}")

    async def _execute_findymail(self, integration_key, integration, inputs, api_key):
        """FindyMail: email finder + verifier."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        first_name = inputs.get('first_name', '')
        last_name = inputs.get('last_name', '')
        domain = inputs.get('domain', '')
        if not first_name or not last_name or not domain:
            raise IntegrationError("FindyMail: first_name, last_name, and domain are required")
        domain = domain.replace('https://', '').replace('http://', '').strip('/')
        payload = {'first_name': first_name, 'last_name': last_name, 'domain': domain}
        logger.info(f"FindyMail call: POST {endpoint} | {first_name} {last_name} @ {domain}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by FindyMail")
            if response.status_code in (401, 403): raise IntegrationError(f"FindyMail auth failed ({response.status_code})")
            if response.status_code == 404: return {'error': 'Email not found', 'inputs': inputs}
            if response.status_code >= 400: raise IntegrationError(f"FindyMail error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("FindyMail timed out")
        except httpx.RequestError as e: raise IntegrationError(f"FindyMail failed: {str(e)}")

    async def _execute_dropcontact(self, integration_key, integration, inputs, api_key):
        """Dropcontact: GDPR-compliant B2B enrichment (no database, real-time)."""
        endpoint = integration['endpoint']
        headers = {'X-Access-Token': api_key, 'Content-Type': 'application/json'}
        first_name = inputs.get('first_name', '')
        last_name = inputs.get('last_name', '')
        company = inputs.get('company', '')
        if not first_name or not last_name or not company:
            raise IntegrationError("Dropcontact: first_name, last_name, and company are required")
        payload = {'data': [{'first_name': first_name, 'last_name': last_name, 'company': company}]}
        logger.info(f"Dropcontact call: POST {endpoint} | {first_name} {last_name} @ {company}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Dropcontact")
            if response.status_code in (401, 403): raise IntegrationError(f"Dropcontact auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Dropcontact error: {response.status_code}")
            result = response.json()
            # Dropcontact returns array, get first item
            if isinstance(result, dict) and 'data' in result and isinstance(result['data'], list) and len(result['data']) > 0:
                return result['data'][0]
            return result
        except httpx.TimeoutException: raise IntegrationError("Dropcontact timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Dropcontact failed: {str(e)}")

    async def _execute_hunter(self, integration_key, integration, inputs, api_key):
        """Hunter: email finder, verifier, domain search. Auth via api_key query param."""
        endpoint = integration['endpoint']
        params = {'api_key': api_key}
        if 'domain_search' in integration_key:
            domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
            if not domain: raise IntegrationError("Hunter: domain is required")
            params['domain'] = domain
        elif 'verify' in integration_key:
            email = inputs.get('email', '')
            if not email: raise IntegrationError("Hunter: email is required")
            params['email'] = email
        else:
            first_name = inputs.get('first_name', '')
            last_name = inputs.get('last_name', '')
            domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
            if not first_name or not last_name or not domain: raise IntegrationError("Hunter: first_name, last_name, and domain are required")
            params.update({'first_name': first_name, 'last_name': last_name, 'domain': domain})
        logger.info(f"Hunter call: GET {endpoint}")
        try:
            response = await self.client.get(endpoint, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by Hunter")
            if response.status_code in (401, 403): raise IntegrationError(f"Hunter auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Hunter error: {response.status_code}")
            result = response.json()
            return result.get('data', result)
        except httpx.TimeoutException: raise IntegrationError("Hunter timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Hunter failed: {str(e)}")

    async def _execute_snov(self, integration_key, integration, inputs, api_key):
        """Snov.io: email finder, verifier, domain prospects."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        if 'prospects' in integration_key or 'domain' in integration_key:
            domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
            if not domain: raise IntegrationError("Snov.io: domain is required")
            payload = {'domain': domain}
        elif 'verify' in integration_key:
            email = inputs.get('email', '')
            if not email: raise IntegrationError("Snov.io: email is required")
            payload = {'emails': [email]}
        else:
            first_name = inputs.get('first_name', '')
            last_name = inputs.get('last_name', '')
            domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
            if not first_name or not last_name or not domain: raise IntegrationError("Snov.io: first_name, last_name, and domain required")
            payload = {'firstName': first_name, 'lastName': last_name, 'domain': domain}
        logger.info(f"Snov.io call: POST {endpoint}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Snov.io")
            if response.status_code in (401, 403): raise IntegrationError(f"Snov.io auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Snov.io error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Snov.io timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Snov.io failed: {str(e)}")

    async def _execute_voilanorbert(self, integration_key, integration, inputs, api_key):
        """VoilaNorbert: email finder with confidence scoring."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Token token={api_key}', 'Content-Type': 'application/json'}
        if 'verify' in integration_key:
            email = inputs.get('email', '')
            if not email: raise IntegrationError("VoilaNorbert: email is required")
            payload = {'email': email}
        else:
            name = inputs.get('name', '')
            domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
            if not name or not domain: raise IntegrationError("VoilaNorbert: name and domain required")
            payload = {'name': name, 'domain': domain}
        logger.info(f"VoilaNorbert call: POST {endpoint}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by VoilaNorbert")
            if response.status_code in (401, 403): raise IntegrationError(f"VoilaNorbert auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"VoilaNorbert error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("VoilaNorbert timed out")
        except httpx.RequestError as e: raise IntegrationError(f"VoilaNorbert failed: {str(e)}")

    async def _execute_anymailfinder(self, integration_key, integration, inputs, api_key):
        """Anymail Finder: email finder (pay-per-result)."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        full_name = inputs.get('full_name', '')
        domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
        if not full_name or not domain: raise IntegrationError("Anymail Finder: full_name and domain required")
        payload = {'full_name': full_name, 'domain': domain}
        logger.info(f"Anymail Finder call: POST {endpoint} | {full_name} @ {domain}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Anymail Finder")
            if response.status_code in (401, 403): raise IntegrationError(f"Anymail Finder auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Anymail Finder error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Anymail Finder timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Anymail Finder failed: {str(e)}")

    async def _execute_getprospect(self, integration_key, integration, inputs, api_key):
        """GetProspect: email finder via GET with apiKey header."""
        endpoint = integration['endpoint']
        headers = {'apiKey': api_key}
        first_name = inputs.get('first_name', '')
        last_name = inputs.get('last_name', '')
        domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
        if not first_name or not last_name or not domain: raise IntegrationError("GetProspect: first_name, last_name, and domain required")
        params = {'firstName': first_name, 'lastName': last_name, 'domain': domain}
        logger.info(f"GetProspect call: GET {endpoint} | {first_name} {last_name} @ {domain}")
        try:
            response = await self.client.get(endpoint, headers=headers, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by GetProspect")
            if response.status_code in (401, 403): raise IntegrationError(f"GetProspect auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"GetProspect error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("GetProspect timed out")
        except httpx.RequestError as e: raise IntegrationError(f"GetProspect failed: {str(e)}")

    async def _execute_leadmagic(self, integration_key, integration, inputs, api_key):
        """LeadMagic: waterfall email + phone enrichment."""
        endpoint = integration['endpoint']
        headers = {'X-API-Key': api_key, 'Content-Type': 'application/json'}
        first_name = inputs.get('first_name', '')
        last_name = inputs.get('last_name', '')
        domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
        if not first_name or not last_name or not domain: raise IntegrationError("LeadMagic: first_name, last_name, and domain required")
        payload = {'first_name': first_name, 'last_name': last_name, 'domain': domain}
        logger.info(f"LeadMagic call: POST {endpoint} | {first_name} {last_name} @ {domain}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by LeadMagic")
            if response.status_code in (401, 403): raise IntegrationError(f"LeadMagic auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"LeadMagic error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("LeadMagic timed out")
        except httpx.RequestError as e: raise IntegrationError(f"LeadMagic failed: {str(e)}")

    async def _execute_kaspr(self, integration_key, integration, inputs, api_key):
        """Kaspr: LinkedIn email + phone finder."""
        endpoint = integration['endpoint']
        headers = {'X-API-Key': api_key, 'Content-Type': 'application/json'}
        first_name = inputs.get('first_name', '')
        last_name = inputs.get('last_name', '')
        domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
        if not first_name or not last_name or not domain: raise IntegrationError("Kaspr: first_name, last_name, and domain required")
        payload = {'first_name': first_name, 'last_name': last_name, 'domain': domain}
        logger.info(f"Kaspr call: POST {endpoint} | {first_name} {last_name} @ {domain}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Kaspr")
            if response.status_code in (401, 403): raise IntegrationError(f"Kaspr auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Kaspr error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Kaspr timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Kaspr failed: {str(e)}")

    async def _execute_lusha(self, integration_key, integration, inputs, api_key):
        """Lusha: B2B contact data — email, phone, company enrichment."""
        endpoint = integration['endpoint']
        headers = {'api_key': api_key, 'Content-Type': 'application/json'}
        if 'company' in integration_key:
            domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
            if not domain: raise IntegrationError("Lusha: domain is required")
            payload = {'domain': domain}
        else:
            first_name = inputs.get('first_name', '')
            last_name = inputs.get('last_name', '')
            company = inputs.get('company', '')
            if not first_name or not last_name or not company: raise IntegrationError("Lusha: first_name, last_name, and company required")
            payload = {'firstName': first_name, 'lastName': last_name, 'company': company}
        logger.info(f"Lusha call: POST {endpoint}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Lusha")
            if response.status_code in (401, 403): raise IntegrationError(f"Lusha auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Lusha error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Lusha timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Lusha failed: {str(e)}")

    async def _execute_securitytrails(self, integration_key, integration, inputs, api_key):
        """SecurityTrails: DNS, WHOIS, subdomain discovery."""
        base_endpoint = integration['endpoint']
        headers = {'APIKEY': api_key}
        domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
        if not domain: raise IntegrationError("SecurityTrails: domain is required")
        url_suffix = integration.get('url_suffix', '')
        endpoint = f"{base_endpoint}{domain}{url_suffix}"
        logger.info(f"SecurityTrails call: GET {endpoint}")
        try:
            response = await self.client.get(endpoint, headers=headers)
            if response.status_code == 429: raise RateLimitError("Rate limited by SecurityTrails")
            if response.status_code in (401, 403): raise IntegrationError(f"SecurityTrails auth failed ({response.status_code})")
            if response.status_code == 404: return {'error': 'Domain not found', 'domain': domain}
            if response.status_code >= 400: raise IntegrationError(f"SecurityTrails error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("SecurityTrails timed out")
        except httpx.RequestError as e: raise IntegrationError(f"SecurityTrails failed: {str(e)}")

    async def _execute_whoisxmlapi(self, integration_key, integration, inputs, api_key):
        """WhoisXML API: WHOIS + DNS lookup. Auth via apiKey query param."""
        endpoint = integration['endpoint']
        domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
        if not domain: raise IntegrationError("WhoisXML API: domain is required")
        params = {'apiKey': api_key, 'domainName': domain, 'outputFormat': 'JSON'}
        if 'dns' in integration_key:
            record_type = inputs.get('type', 'A')
            params['type'] = record_type
        logger.info(f"WhoisXML API call: GET {endpoint} | domain={domain}")
        try:
            response = await self.client.get(endpoint, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by WhoisXML API")
            if response.status_code in (401, 403): raise IntegrationError(f"WhoisXML API auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"WhoisXML API error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("WhoisXML API timed out")
        except httpx.RequestError as e: raise IntegrationError(f"WhoisXML API failed: {str(e)}")

    async def _execute_domaintools(self, integration_key, integration, inputs, api_key):
        """DomainTools: WHOIS with risk scoring. Auth via api_key query param."""
        base_endpoint = integration['endpoint']
        domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
        if not domain: raise IntegrationError("DomainTools: domain is required")
        url_suffix = integration.get('url_suffix', '/whois/parsed')
        endpoint = f"{base_endpoint}{domain}{url_suffix}"
        params = {'api_key': api_key}
        logger.info(f"DomainTools call: GET {endpoint}")
        try:
            response = await self.client.get(endpoint, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by DomainTools")
            if response.status_code in (401, 403): raise IntegrationError(f"DomainTools auth failed ({response.status_code})")
            if response.status_code == 404: return {'error': 'Domain not found', 'domain': domain}
            if response.status_code >= 400: raise IntegrationError(f"DomainTools error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("DomainTools timed out")
        except httpx.RequestError as e: raise IntegrationError(f"DomainTools failed: {str(e)}")

    async def _execute_lob(self, integration_key, integration, inputs, api_key):
        """Lob: address verification + send postcards/letters. Uses Basic auth (api_key as username)."""
        import base64
        endpoint = integration['endpoint']
        auth_str = base64.b64encode(f"{api_key}:".encode()).decode()
        headers = {'Authorization': f'Basic {auth_str}', 'Content-Type': 'application/json'}
        if 'validate' in integration_key or 'verif' in integration_key:
            payload = {
                'primary_line': inputs.get('address_line1', ''),
                'city': inputs.get('city', ''),
                'state': inputs.get('state', ''),
                'zip_code': inputs.get('zip_code', ''),
            }
            if not payload['primary_line']: raise IntegrationError("Lob: address_line1 is required")
        else:
            to_name = inputs.get('to_name', '')
            to_address = inputs.get('to_address', '')
            message = inputs.get('message', '')
            if not to_name or not to_address or not message: raise IntegrationError("Lob: to_name, to_address, and message required")
            payload = {'to': {'name': to_name, 'address_line1': to_address}, 'front': f'<html><body><h1>{message}</h1></body></html>', 'back': f'<html><body><p>{message}</p></body></html>'}
        logger.info(f"Lob call: POST {endpoint}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Lob")
            if response.status_code in (401, 403): raise IntegrationError(f"Lob auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Lob error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Lob timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Lob failed: {str(e)}")

    async def _execute_postgrid(self, integration_key, integration, inputs, api_key):
        """PostGrid: address verification + direct mail."""
        endpoint = integration['endpoint']
        headers = {'x-api-key': api_key, 'Content-Type': 'application/json'}
        if 'validate' in integration_key or 'verif' in integration_key:
            payload = {
                'line1': inputs.get('address_line1', ''),
                'city': inputs.get('city', ''),
                'provinceOrState': inputs.get('province_or_state', ''),
                'postalOrZip': inputs.get('postal_or_zip', ''),
                'country': inputs.get('country', 'US'),
            }
            if not payload['line1']: raise IntegrationError("PostGrid: address_line1 is required")
        else:
            to_name = inputs.get('to_name', '')
            to_address = inputs.get('to_address', '')
            html_content = inputs.get('html_content', '')
            if not to_name or not to_address or not html_content: raise IntegrationError("PostGrid: to_name, to_address, and html_content required")
            payload = {'to': {'name': to_name, 'addressLine1': to_address}, 'html': html_content}
        logger.info(f"PostGrid call: POST {endpoint}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by PostGrid")
            if response.status_code in (401, 403): raise IntegrationError(f"PostGrid auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"PostGrid error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("PostGrid timed out")
        except httpx.RequestError as e: raise IntegrationError(f"PostGrid failed: {str(e)}")

    async def _execute_smarty(self, integration_key, integration, inputs, api_key):
        """Smarty: address validation + geocoding. Auth via auth-token header."""
        endpoint = integration['endpoint']
        headers = {'auth-token': api_key}
        street = inputs.get('street', '')
        city = inputs.get('city', '')
        state = inputs.get('state', '')
        if not street: raise IntegrationError("Smarty: street address is required")
        params = {'street': street, 'city': city, 'state': state, 'candidates': 1}
        logger.info(f"Smarty call: GET {endpoint} | {street}, {city}, {state}")
        try:
            response = await self.client.get(endpoint, headers=headers, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by Smarty")
            if response.status_code in (401, 403): raise IntegrationError(f"Smarty auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Smarty error: {response.status_code}")
            result = response.json()
            if isinstance(result, list) and len(result) > 0: return result[0]
            return result
        except httpx.TimeoutException: raise IntegrationError("Smarty timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Smarty failed: {str(e)}")

    async def _execute_handwrytten(self, integration_key, integration, inputs, api_key):
        """Handwrytten: send real handwritten notes via robot pen."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        recipient_name = inputs.get('recipient_name', '')
        recipient_address = inputs.get('recipient_address', '')
        message = inputs.get('message', '')
        if not recipient_name or not recipient_address or not message: raise IntegrationError("Handwrytten: recipient_name, recipient_address, and message required")
        payload = {
            'recipient_name': recipient_name,
            'recipient_address': recipient_address,
            'message': message,
        }
        card_id = inputs.get('card_id')
        if card_id: payload['card_id'] = card_id
        logger.info(f"Handwrytten call: POST {endpoint} | to: {recipient_name}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Handwrytten")
            if response.status_code in (401, 403): raise IntegrationError(f"Handwrytten auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Handwrytten error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Handwrytten timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Handwrytten failed: {str(e)}")

    async def _execute_instantly(self, integration_key, integration, inputs, api_key):
        """Instantly: add leads to cold email campaigns."""
        endpoint = integration['endpoint']
        campaign_id = inputs.get('campaign_id', '')
        email = inputs.get('email', '')
        if not campaign_id or not email: raise IntegrationError("Instantly: campaign_id and email required")
        payload = {
            'api_key': api_key,
            'campaign_id': campaign_id,
            'email': email,
            'first_name': inputs.get('first_name', ''),
            'last_name': inputs.get('last_name', ''),
            'company_name': inputs.get('company_name', ''),
        }
        logger.info(f"Instantly call: POST {endpoint} | {email} -> campaign {campaign_id}")
        try:
            response = await self.client.post(endpoint, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Instantly")
            if response.status_code in (401, 403): raise IntegrationError(f"Instantly auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Instantly error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Instantly timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Instantly failed: {str(e)}")

    async def _execute_lemlist(self, integration_key, integration, inputs, api_key):
        """Lemlist: add leads to outreach sequences."""
        import base64
        campaign_id = inputs.get('campaign_id', '')
        email = inputs.get('email', '')
        if not campaign_id or not email: raise IntegrationError("Lemlist: campaign_id and email required")
        endpoint = f"https://api.lemlist.com/api/campaigns/{campaign_id}/leads/{email}"
        auth_str = base64.b64encode(f":{api_key}".encode()).decode()
        headers = {'Authorization': f'Basic {auth_str}', 'Content-Type': 'application/json'}
        payload = {
            'firstName': inputs.get('first_name', ''),
            'lastName': inputs.get('last_name', ''),
            'companyName': inputs.get('company_name', ''),
        }
        logger.info(f"Lemlist call: POST {endpoint}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Lemlist")
            if response.status_code in (401, 403): raise IntegrationError(f"Lemlist auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Lemlist error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Lemlist timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Lemlist failed: {str(e)}")

    async def _execute_woodpecker(self, integration_key, integration, inputs, api_key):
        """Woodpecker: add prospects to cold email campaigns."""
        import base64
        endpoint = integration['endpoint']
        campaign_id = inputs.get('campaign_id', '')
        email = inputs.get('email', '')
        if not campaign_id or not email: raise IntegrationError("Woodpecker: campaign_id and email required")
        auth_str = base64.b64encode(f"{api_key}:".encode()).decode()
        headers = {'Authorization': f'Basic {auth_str}', 'Content-Type': 'application/json'}
        payload = {
            'campaign': {'campaign_id': int(campaign_id)},
            'prospects': [{'email': email, 'first_name': inputs.get('first_name', ''), 'last_name': inputs.get('last_name', ''), 'company': inputs.get('company', '')}],
        }
        logger.info(f"Woodpecker call: POST {endpoint} | {email} -> campaign {campaign_id}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Woodpecker")
            if response.status_code in (401, 403): raise IntegrationError(f"Woodpecker auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Woodpecker error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Woodpecker timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Woodpecker failed: {str(e)}")

    async def _execute_smartlead(self, integration_key, integration, inputs, api_key):
        """SmartLead: add leads to cold email campaigns."""
        campaign_id = inputs.get('campaign_id', '')
        email = inputs.get('email', '')
        if not campaign_id or not email: raise IntegrationError("SmartLead: campaign_id and email required")
        endpoint = f"https://server.smartlead.ai/api/v1/campaigns/{campaign_id}/leads"
        params = {'api_key': api_key}
        payload = {
            'lead_list': [{'email': email, 'first_name': inputs.get('first_name', ''), 'last_name': inputs.get('last_name', ''), 'company_name': inputs.get('company_name', '')}],
        }
        logger.info(f"SmartLead call: POST {endpoint} | {email} -> campaign {campaign_id}")
        try:
            response = await self.client.post(endpoint, params=params, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by SmartLead")
            if response.status_code in (401, 403): raise IntegrationError(f"SmartLead auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"SmartLead error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("SmartLead timed out")
        except httpx.RequestError as e: raise IntegrationError(f"SmartLead failed: {str(e)}")

    async def _execute_crunchbase(self, integration_key, integration, inputs, api_key):
        """Crunchbase: company/funding data. Auth via user_key query param."""
        if 'search' in integration_key:
            endpoint = integration['endpoint']
            params = {'user_key': api_key}
            query = inputs.get('query', '')
            if not query: raise IntegrationError("Crunchbase: search query is required")
            payload = {'field_ids': ['identifier', 'short_description', 'funding_total', 'num_funding_rounds'], 'query': query, 'limit': 25}
            logger.info(f"Crunchbase search: POST {endpoint} | query={query}")
            try:
                response = await self.client.post(endpoint, params=params, json=payload)
                if response.status_code == 429: raise RateLimitError("Rate limited by Crunchbase")
                if response.status_code in (401, 403): raise IntegrationError(f"Crunchbase auth failed ({response.status_code})")
                if response.status_code >= 400: raise IntegrationError(f"Crunchbase error: {response.status_code}")
                return response.json()
            except httpx.TimeoutException: raise IntegrationError("Crunchbase timed out")
            except httpx.RequestError as e: raise IntegrationError(f"Crunchbase failed: {str(e)}")
        else:
            entity_id = inputs.get('entity_id', '').replace('https://', '').replace('http://', '').strip('/')
            if not entity_id: raise IntegrationError("Crunchbase: entity_id is required")
            endpoint = f"{integration['endpoint']}{entity_id}"
            params = {'user_key': api_key, 'card_ids': 'funding_rounds'}
            logger.info(f"Crunchbase lookup: GET {endpoint}")
            try:
                response = await self.client.get(endpoint, params=params)
                if response.status_code == 429: raise RateLimitError("Rate limited by Crunchbase")
                if response.status_code in (401, 403): raise IntegrationError(f"Crunchbase auth failed ({response.status_code})")
                if response.status_code == 404: return {'error': 'Company not found', 'entity_id': entity_id}
                if response.status_code >= 400: raise IntegrationError(f"Crunchbase error: {response.status_code}")
                return response.json()
            except httpx.TimeoutException: raise IntegrationError("Crunchbase timed out")
            except httpx.RequestError as e: raise IntegrationError(f"Crunchbase failed: {str(e)}")

    async def _execute_opencorporates(self, integration_key, integration, inputs, api_key):
        """OpenCorporates: company registration data worldwide."""
        if 'filings' in integration_key:
            jurisdiction = inputs.get('jurisdiction_code', '')
            company_number = inputs.get('company_number', '')
            if not jurisdiction or not company_number: raise IntegrationError("OpenCorporates: jurisdiction_code and company_number required")
            endpoint = f"https://api.opencorporates.com/v0.4/companies/{jurisdiction}/{company_number}"
            params = {'api_token': api_key}
        else:
            endpoint = integration['endpoint']
            q = inputs.get('q', '')
            if not q: raise IntegrationError("OpenCorporates: company name search query required")
            params = {'api_token': api_key, 'q': q}
        logger.info(f"OpenCorporates call: GET {endpoint}")
        try:
            response = await self.client.get(endpoint, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by OpenCorporates")
            if response.status_code in (401, 403): raise IntegrationError(f"OpenCorporates auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"OpenCorporates error: {response.status_code}")
            result = response.json()
            return result.get('results', result)
        except httpx.TimeoutException: raise IntegrationError("OpenCorporates timed out")
        except httpx.RequestError as e: raise IntegrationError(f"OpenCorporates failed: {str(e)}")

    async def _execute_tracxn(self, integration_key, integration, inputs, api_key):
        """Tracxn: startup data + funding + competitive landscape."""
        endpoint = integration['endpoint']
        headers = {'accessToken': api_key, 'Content-Type': 'application/json'}
        domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
        if not domain: raise IntegrationError("Tracxn: domain is required")
        payload = {'domain': domain}
        logger.info(f"Tracxn call: POST {endpoint} | domain={domain}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Tracxn")
            if response.status_code in (401, 403): raise IntegrationError(f"Tracxn auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Tracxn error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Tracxn timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Tracxn failed: {str(e)}")

    async def _execute_dealroom(self, integration_key, integration, inputs, api_key):
        """Dealroom: startup ecosystem data (EU-focused)."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}'}
        domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
        if not domain: raise IntegrationError("Dealroom: domain is required")
        params = {'domain': domain}
        logger.info(f"Dealroom call: GET {endpoint} | domain={domain}")
        try:
            response = await self.client.get(endpoint, headers=headers, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by Dealroom")
            if response.status_code in (401, 403): raise IntegrationError(f"Dealroom auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Dealroom error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Dealroom timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Dealroom failed: {str(e)}")

    async def _execute_phantombuster(self, integration_key, integration, inputs, api_key):
        """PhantomBuster: launch phantoms for social scraping/automation."""
        endpoint = integration['endpoint']
        headers = {'X-Phantombuster-Key': api_key, 'Content-Type': 'application/json'}
        phantom_id = inputs.get('phantom_id', '')
        if not phantom_id: raise IntegrationError("PhantomBuster: phantom_id is required")
        payload = {'id': phantom_id}
        if 'scrape_profile' in integration_key:
            profile_url = inputs.get('profile_url', '')
            if not profile_url: raise IntegrationError("PhantomBuster: profile_url required")
            payload['argument'] = {'url': profile_url}
        elif inputs.get('argument'):
            import json as json_mod
            try:
                payload['argument'] = json_mod.loads(inputs['argument']) if isinstance(inputs['argument'], str) else inputs['argument']
            except Exception:
                payload['argument'] = {'input': inputs['argument']}
        logger.info(f"PhantomBuster call: POST {endpoint} | phantom_id={phantom_id}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by PhantomBuster")
            if response.status_code in (401, 403): raise IntegrationError(f"PhantomBuster auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"PhantomBuster error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("PhantomBuster timed out")
        except httpx.RequestError as e: raise IntegrationError(f"PhantomBuster failed: {str(e)}")

    async def _execute_tweetscout(self, integration_key, integration, inputs, api_key):
        """Tweetscout: Twitter/X audience analytics."""
        handle = inputs.get('handle', '').lstrip('@')
        if not handle: raise IntegrationError("Tweetscout: Twitter handle is required")
        endpoint = f"{integration['endpoint']}{handle}"
        headers = {'ApiKey': api_key}
        logger.info(f"Tweetscout call: GET {endpoint}")
        try:
            response = await self.client.get(endpoint, headers=headers)
            if response.status_code == 429: raise RateLimitError("Rate limited by Tweetscout")
            if response.status_code in (401, 403): raise IntegrationError(f"Tweetscout auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Tweetscout error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Tweetscout timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Tweetscout failed: {str(e)}")

    async def _execute_socialdata(self, integration_key, integration, inputs, api_key):
        """SocialData: Twitter/X profile data (cheaper alternative)."""
        username = inputs.get('username', '').lstrip('@')
        if not username: raise IntegrationError("SocialData: Twitter username is required")
        endpoint = f"{integration['endpoint']}{username}"
        headers = {'Authorization': f'Bearer {api_key}'}
        logger.info(f"SocialData call: GET {endpoint}")
        try:
            response = await self.client.get(endpoint, headers=headers)
            if response.status_code == 429: raise RateLimitError("Rate limited by SocialData")
            if response.status_code in (401, 403): raise IntegrationError(f"SocialData auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"SocialData error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("SocialData timed out")
        except httpx.RequestError as e: raise IntegrationError(f"SocialData failed: {str(e)}")

    async def _execute_sendoso(self, integration_key, integration, inputs, api_key):
        """Sendoso: send gifts, swag, eGifts to prospects."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        recipient_email = inputs.get('recipient_email', '')
        recipient_name = inputs.get('recipient_name', '')
        if not recipient_email or not recipient_name: raise IntegrationError("Sendoso: recipient_email and recipient_name required")
        payload = {'recipient': {'email': recipient_email, 'name': recipient_name}, 'message': inputs.get('message', '')}
        if inputs.get('gift_type'): payload['gift_type'] = inputs['gift_type']
        logger.info(f"Sendoso call: POST {endpoint} | to: {recipient_email}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Sendoso")
            if response.status_code in (401, 403): raise IntegrationError(f"Sendoso auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Sendoso error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Sendoso timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Sendoso failed: {str(e)}")

    async def _execute_reachdesk(self, integration_key, integration, inputs, api_key):
        """Reachdesk: direct mail + digital gifting for B2B."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        recipient_email = inputs.get('recipient_email', '')
        recipient_name = inputs.get('recipient_name', '')
        gift_id = inputs.get('gift_id', '')
        if not recipient_email or not recipient_name or not gift_id: raise IntegrationError("Reachdesk: recipient_email, recipient_name, and gift_id required")
        payload = {'recipient': {'email': recipient_email, 'name': recipient_name}, 'gift_id': gift_id, 'message': inputs.get('message', '')}
        logger.info(f"Reachdesk call: POST {endpoint} | to: {recipient_email}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Reachdesk")
            if response.status_code in (401, 403): raise IntegrationError(f"Reachdesk auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Reachdesk error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Reachdesk timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Reachdesk failed: {str(e)}")

    async def _execute_alyce(self, integration_key, integration, inputs, api_key):
        """Alyce: AI-powered personal gifting for sales."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        recipient_email = inputs.get('recipient_email', '')
        recipient_name = inputs.get('recipient_name', '')
        if not recipient_email or not recipient_name: raise IntegrationError("Alyce: recipient_email and recipient_name required")
        payload = {'recipient': {'email': recipient_email, 'name': recipient_name}, 'message': inputs.get('message', '')}
        if inputs.get('gift_id'): payload['gift_id'] = inputs['gift_id']
        logger.info(f"Alyce call: POST {endpoint} | to: {recipient_email}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Alyce")
            if response.status_code in (401, 403): raise IntegrationError(f"Alyce auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Alyce error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Alyce timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Alyce failed: {str(e)}")

    async def _execute_tye(self, integration_key, integration, inputs, api_key):
        """Tye: CRM duplicate detection and data quality."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        payload = {}
        if inputs.get('email'): payload['email'] = inputs['email']
        if inputs.get('name'): payload['name'] = inputs['name']
        if inputs.get('company'): payload['company'] = inputs['company']
        if not payload: raise IntegrationError("Tye: at least one of email, name, or company required")
        logger.info(f"Tye call: POST {endpoint}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Tye")
            if response.status_code in (401, 403): raise IntegrationError(f"Tye auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Tye error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Tye timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Tye failed: {str(e)}")

    async def _execute_neverbounce(self, integration_key, integration, inputs, api_key):
        """NeverBounce: email verification. Auth via key query param."""
        endpoint = integration['endpoint']
        email = inputs.get('email', '')
        if not email: raise IntegrationError("NeverBounce: email is required")
        params = {'key': api_key, 'email': email}
        logger.info(f"NeverBounce call: GET {endpoint} | email={email}")
        try:
            response = await self.client.get(endpoint, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by NeverBounce")
            if response.status_code in (401, 403): raise IntegrationError(f"NeverBounce auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"NeverBounce error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("NeverBounce timed out")
        except httpx.RequestError as e: raise IntegrationError(f"NeverBounce failed: {str(e)}")

    async def _execute_briteverify(self, integration_key, integration, inputs, api_key):
        """BriteVerify: real-time email verification."""
        endpoint = integration['endpoint']
        headers = {'ApiKey': api_key}
        email = inputs.get('email', '')
        if not email: raise IntegrationError("BriteVerify: email is required")
        params = {'email': email}
        logger.info(f"BriteVerify call: GET {endpoint} | email={email}")
        try:
            response = await self.client.get(endpoint, headers=headers, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by BriteVerify")
            if response.status_code in (401, 403): raise IntegrationError(f"BriteVerify auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"BriteVerify error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("BriteVerify timed out")
        except httpx.RequestError as e: raise IntegrationError(f"BriteVerify failed: {str(e)}")

    async def _execute_g2(self, integration_key, integration, inputs, api_key):
        """G2: software review data and ratings."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Token token={api_key}'}
        product_name = inputs.get('product_name', '')
        if not product_name: raise IntegrationError("G2: product_name is required")
        params = {'filter[name]': product_name}
        logger.info(f"G2 call: GET {endpoint} | product={product_name}")
        try:
            response = await self.client.get(endpoint, headers=headers, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by G2")
            if response.status_code in (401, 403): raise IntegrationError(f"G2 auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"G2 error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("G2 timed out")
        except httpx.RequestError as e: raise IntegrationError(f"G2 failed: {str(e)}")

    async def _execute_trustpilot(self, integration_key, integration, inputs, api_key):
        """Trustpilot: business review data. Auth via apikey query param."""
        endpoint = integration['endpoint']
        domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
        if not domain: raise IntegrationError("Trustpilot: domain is required")
        params = {'apikey': api_key, 'name': domain}
        logger.info(f"Trustpilot call: GET {endpoint} | domain={domain}")
        try:
            response = await self.client.get(endpoint, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by Trustpilot")
            if response.status_code in (401, 403): raise IntegrationError(f"Trustpilot auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Trustpilot error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Trustpilot timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Trustpilot failed: {str(e)}")

    async def _execute_birdeye(self, integration_key, integration, inputs, api_key):
        """Birdeye: review aggregation from 200+ sites."""
        base_endpoint = integration['endpoint']
        business_id = inputs.get('business_id', '')
        if not business_id: raise IntegrationError("Birdeye: business_id is required")
        endpoint = f"{base_endpoint}{business_id}"
        headers = {'api_key': api_key}
        params = {}
        if inputs.get('source'): params['sindex'] = inputs['source']
        logger.info(f"Birdeye call: GET {endpoint}")
        try:
            response = await self.client.get(endpoint, headers=headers, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by Birdeye")
            if response.status_code in (401, 403): raise IntegrationError(f"Birdeye auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Birdeye error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Birdeye timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Birdeye failed: {str(e)}")

    async def _execute_coresignal(self, integration_key, integration, inputs, api_key):
        """Coresignal: company data, employees, job postings from public sources."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        if 'employees' in integration_key:
            domain = inputs.get('domain', '').replace('https://', '').replace('http://', '').strip('/')
            if not domain: raise IntegrationError("Coresignal: domain is required")
            payload = {'website': domain}
        else:
            query = inputs.get('query', '')
            if not query: raise IntegrationError("Coresignal: search query is required")
            payload = {'keyword': query}
            if inputs.get('size'): payload['employees_count'] = inputs['size']
        logger.info(f"Coresignal call: POST {endpoint}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Coresignal")
            if response.status_code in (401, 403): raise IntegrationError(f"Coresignal auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Coresignal error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Coresignal timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Coresignal failed: {str(e)}")

    async def _execute_adzuna(self, integration_key, integration, inputs, api_key):
        """Adzuna: job posting data across 16 countries. Auth via app_id + app_key query params."""
        country = inputs.get('country', 'gb').lower()
        endpoint = f"https://api.adzuna.com/v1/api/jobs/{country}/search/1"
        what = inputs.get('what', '')
        if not what: raise IntegrationError("Adzuna: job search keywords required")
        params = {'app_id': api_key, 'app_key': api_key, 'what': what, 'results_per_page': 20}
        if inputs.get('where'): params['where'] = inputs['where']
        logger.info(f"Adzuna call: GET {endpoint} | what={what}")
        try:
            response = await self.client.get(endpoint, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by Adzuna")
            if response.status_code in (401, 403): raise IntegrationError(f"Adzuna auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Adzuna error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Adzuna timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Adzuna failed: {str(e)}")

    async def _execute_arbeitnow(self, integration_key, integration, inputs, api_key):
        """Arbeitnow: free job board API — no auth required."""
        endpoint = integration['endpoint']
        params = {}
        if inputs.get('query'): params['search'] = inputs['query']
        logger.info(f"Arbeitnow call: GET {endpoint}")
        try:
            response = await self.client.get(endpoint, params=params)
            if response.status_code >= 400: raise IntegrationError(f"Arbeitnow error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Arbeitnow timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Arbeitnow failed: {str(e)}")

    async def _execute_peopledatalabs(self, integration_key, integration, inputs, api_key):
        """People Data Labs: person/company data API. Auth via X-Api-Key header."""
        endpoint = integration['endpoint']
        headers = {'X-Api-Key': api_key}
        if 'search' in integration_key:
            query = inputs.get('query', '')
            if not query: raise IntegrationError("People Data Labs: SQL query is required")
            params = {'sql': query, 'size': 10}
        else:
            params = {}
            if inputs.get('email'): params['email'] = inputs['email']
            if inputs.get('name'): params['name'] = inputs['name']
            if inputs.get('company'): params['company'] = inputs['company']
            if not params: raise IntegrationError("People Data Labs: at least one of email, name, or company required")
        logger.info(f"People Data Labs call: GET {endpoint}")
        try:
            response = await self.client.get(endpoint, headers=headers, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by People Data Labs")
            if response.status_code in (401, 403): raise IntegrationError(f"People Data Labs auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"People Data Labs error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("People Data Labs timed out")
        except httpx.RequestError as e: raise IntegrationError(f"People Data Labs failed: {str(e)}")

    async def _execute_fixer(self, integration_key, integration, inputs, api_key):
        """Fixer: currency exchange rates. Auth via access_key query param."""
        endpoint = integration['endpoint']
        params = {'access_key': api_key}
        if 'convert' in integration_key:
            from_cur = inputs.get('from', 'USD').upper()
            to_cur = inputs.get('to', 'EUR').upper()
            amount = inputs.get('amount', '1')
            params.update({'from': from_cur, 'to': to_cur, 'amount': amount})
        else:
            if inputs.get('base'): params['base'] = inputs['base'].upper()
            if inputs.get('symbols'): params['symbols'] = inputs['symbols'].upper()
        logger.info(f"Fixer call: GET {endpoint}")
        try:
            response = await self.client.get(endpoint, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by Fixer")
            if response.status_code in (401, 403): raise IntegrationError(f"Fixer auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Fixer error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Fixer timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Fixer failed: {str(e)}")

    async def _execute_exchangerateapi(self, integration_key, integration, inputs, api_key):
        """ExchangeRate-API: simple currency conversion. API key is part of URL path."""
        from_cur = inputs.get('from', 'USD').upper()
        to_cur = inputs.get('to', 'EUR').upper()
        amount = inputs.get('amount', '1')
        endpoint = f"https://v6.exchangerate-api.com/v6/{api_key}/pair/{from_cur}/{to_cur}/{amount}"
        logger.info(f"ExchangeRate-API call: GET pair/{from_cur}/{to_cur}/{amount}")
        try:
            response = await self.client.get(endpoint)
            if response.status_code == 429: raise RateLimitError("Rate limited by ExchangeRate-API")
            if response.status_code in (401, 403): raise IntegrationError(f"ExchangeRate-API auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"ExchangeRate-API error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("ExchangeRate-API timed out")
        except httpx.RequestError as e: raise IntegrationError(f"ExchangeRate-API failed: {str(e)}")

    async def _execute_openexchangerates(self, integration_key, integration, inputs, api_key):
        """Open Exchange Rates: exchange rates. Auth via app_id query param."""
        endpoint = integration['endpoint']
        params = {'app_id': api_key}
        if inputs.get('base'): params['base'] = inputs['base'].upper()
        if inputs.get('symbols'): params['symbols'] = inputs['symbols'].upper()
        logger.info(f"Open Exchange Rates call: GET {endpoint}")
        try:
            response = await self.client.get(endpoint, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by Open Exchange Rates")
            if response.status_code in (401, 403): raise IntegrationError(f"Open Exchange Rates auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Open Exchange Rates error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Open Exchange Rates timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Open Exchange Rates failed: {str(e)}")

    async def _execute_screenshotone(self, integration_key, integration, inputs, api_key):
        """ScreenshotOne: website screenshot API. Auth via access_key query param."""
        endpoint = integration['endpoint']
        url = inputs.get('url', '')
        if not url: raise IntegrationError("ScreenshotOne: url is required")
        params = {'access_key': api_key, 'url': url, 'response_type': 'json'}
        if inputs.get('full_page'): params['full_page'] = inputs['full_page']
        if inputs.get('format'): params['format'] = inputs['format']
        logger.info(f"ScreenshotOne call: GET {endpoint} | url={url}")
        try:
            response = await self.client.get(endpoint, params=params, timeout=30.0)
            if response.status_code == 429: raise RateLimitError("Rate limited by ScreenshotOne")
            if response.status_code in (401, 403): raise IntegrationError(f"ScreenshotOne auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"ScreenshotOne error: {response.status_code}")
            content_type = response.headers.get('content-type', '')
            if 'json' in content_type: return response.json()
            return {'screenshot_url': str(response.url), 'status': 'captured'}
        except httpx.TimeoutException: raise IntegrationError("ScreenshotOne timed out")
        except httpx.RequestError as e: raise IntegrationError(f"ScreenshotOne failed: {str(e)}")

    async def _execute_urlbox(self, integration_key, integration, inputs, api_key):
        """Urlbox: pixel-perfect website screenshots. API key is part of URL."""
        url = inputs.get('url', '')
        if not url: raise IntegrationError("Urlbox: url is required")
        import urllib.parse
        encoded_url = urllib.parse.quote(url, safe='')
        endpoint = f"https://api.urlbox.io/v1/{api_key}/png?url={encoded_url}"
        params = {}
        if inputs.get('width'): params['width'] = inputs['width']
        if inputs.get('height'): params['height'] = inputs['height']
        if inputs.get('format'): endpoint = endpoint.replace('/png?', f"/{inputs['format']}?")
        logger.info(f"Urlbox call: GET screenshot for {url}")
        try:
            response = await self.client.get(endpoint, params=params, timeout=30.0)
            if response.status_code == 429: raise RateLimitError("Rate limited by Urlbox")
            if response.status_code in (401, 403): raise IntegrationError(f"Urlbox auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Urlbox error: {response.status_code}")
            return {'renderUrl': str(response.url), 'status': 'captured', 'url': url}
        except httpx.TimeoutException: raise IntegrationError("Urlbox timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Urlbox failed: {str(e)}")

    async def _execute_screenshotlayer(self, integration_key, integration, inputs, api_key):
        """Screenshotlayer: simple website screenshot. Auth via access_key query param."""
        endpoint = integration['endpoint']
        url = inputs.get('url', '')
        if not url: raise IntegrationError("Screenshotlayer: url is required")
        params = {'access_key': api_key, 'url': url}
        if inputs.get('viewport'): params['viewport'] = inputs['viewport']
        if inputs.get('format'): params['format'] = inputs['format']
        logger.info(f"Screenshotlayer call: GET {endpoint} | url={url}")
        try:
            response = await self.client.get(endpoint, params=params, timeout=30.0)
            if response.status_code == 429: raise RateLimitError("Rate limited by Screenshotlayer")
            if response.status_code in (401, 403): raise IntegrationError(f"Screenshotlayer auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Screenshotlayer error: {response.status_code}")
            content_type = response.headers.get('content-type', '')
            if 'json' in content_type: return response.json()
            return {'screenshot_url': str(response.url), 'status': 'captured', 'url': url}
        except httpx.TimeoutException: raise IntegrationError("Screenshotlayer timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Screenshotlayer failed: {str(e)}")

    async def _execute_textmagic(self, integration_key, integration, inputs, api_key):
        """Textmagic: business SMS API."""
        endpoint = integration['endpoint']
        headers = {'X-TM-Key': api_key, 'Content-Type': 'application/json'}
        phone = inputs.get('phone', '')
        text = inputs.get('text', '')
        if not phone or not text: raise IntegrationError("Textmagic: phone and text are required")
        payload = {'phones': phone, 'text': text}
        logger.info(f"Textmagic call: POST {endpoint} | to: {phone}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Textmagic")
            if response.status_code in (401, 403): raise IntegrationError(f"Textmagic auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Textmagic error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Textmagic timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Textmagic failed: {str(e)}")

    async def _execute_clicksend(self, integration_key, integration, inputs, api_key):
        """ClickSend: SMS via Basic auth (username:api_key)."""
        import base64
        endpoint = integration['endpoint']
        auth_str = base64.b64encode(f"api:{api_key}".encode()).decode()
        headers = {'Authorization': f'Basic {auth_str}', 'Content-Type': 'application/json'}
        to = inputs.get('to', '')
        body = inputs.get('body', '')
        if not to or not body: raise IntegrationError("ClickSend: to and body are required")
        message = {'to': to, 'body': body}
        if inputs.get('from'): message['from'] = inputs['from']
        payload = {'messages': [message]}
        logger.info(f"ClickSend call: POST {endpoint} | to: {to}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by ClickSend")
            if response.status_code in (401, 403): raise IntegrationError(f"ClickSend auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"ClickSend error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("ClickSend timed out")
        except httpx.RequestError as e: raise IntegrationError(f"ClickSend failed: {str(e)}")

    async def _execute_messagebird(self, integration_key, integration, inputs, api_key):
        """MessageBird: SMS + WhatsApp messaging."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'AccessKey {api_key}', 'Content-Type': 'application/json'}
        if 'whatsapp' in integration_key:
            to = inputs.get('to', '')
            text = inputs.get('text', '')
            channel_id = inputs.get('channel_id', '')
            if not to or not text or not channel_id: raise IntegrationError("MessageBird WhatsApp: to, text, and channel_id required")
            payload = {'to': to, 'type': 'text', 'content': {'text': text}, 'from': channel_id}
        else:
            recipients = inputs.get('recipients', '')
            body = inputs.get('body', '')
            if not recipients or not body: raise IntegrationError("MessageBird SMS: recipients and body required")
            payload = {'recipients': [recipients], 'body': body}
            if inputs.get('originator'): payload['originator'] = inputs['originator']
        logger.info(f"MessageBird call: POST {endpoint}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by MessageBird")
            if response.status_code in (401, 403): raise IntegrationError(f"MessageBird auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"MessageBird error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("MessageBird timed out")
        except httpx.RequestError as e: raise IntegrationError(f"MessageBird failed: {str(e)}")

    async def _execute_reversecontact(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """Execute a ReverseContact API request. Reverse email → LinkedIn profile lookup."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}'}

        email = inputs.get('email', '')
        if not email:
            raise IntegrationError("ReverseContact: email is required")

        params = {'email': email}
        logger.info(f"ReverseContact API call: GET {endpoint} | Email: {email[:4]}***")

        try:
            response = await self.client.get(endpoint, headers=headers, params=params)
            if response.status_code == 429:
                raise RateLimitError("Rate limited by ReverseContact")
            if response.status_code in (401, 403):
                raise IntegrationError(f"ReverseContact authentication failed ({response.status_code})")
            if response.status_code == 404:
                return {'error': 'No LinkedIn profile found for this email', 'email': email}
            if response.status_code >= 400:
                raise IntegrationError(f"ReverseContact API error: {response.status_code}")
            result = response.json()
            logger.info(f"ReverseContact: found profile for email")
            return result
        except httpx.TimeoutException:
            raise IntegrationError("ReverseContact API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"ReverseContact API request failed: {str(e)}")

    async def _execute_datagma(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """Execute a Datagma API request. Uses apiId query param auth. Input: LinkedIn URL or email."""
        endpoint = integration['endpoint']

        data_value = inputs.get('data', '')
        if not data_value:
            raise IntegrationError("Datagma: LinkedIn URL or email is required")

        params = {'apiId': api_key, 'data': data_value}
        logger.info(f"Datagma API call: GET {endpoint} | Data: {data_value[:40]}...")

        try:
            response = await self.client.get(endpoint, params=params)
            if response.status_code == 429:
                raise RateLimitError("Rate limited by Datagma")
            if response.status_code in (401, 403):
                raise IntegrationError(f"Datagma authentication failed ({response.status_code})")
            if response.status_code == 404:
                return {'error': 'Contact not found', 'data': data_value}
            if response.status_code >= 400:
                raise IntegrationError(f"Datagma API error: {response.status_code}")
            result = response.json()
            logger.info(f"Datagma: enrichment received")
            return result
        except httpx.TimeoutException:
            raise IntegrationError("Datagma API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"Datagma API request failed: {str(e)}")

    async def _execute_predictleads(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """Execute a PredictLeads API request. URL: /companies/{domain}/job_openings or /signals."""
        base_endpoint = integration['endpoint']
        url_suffix = integration.get('url_suffix', '')
        headers = {'X-Api-Token': api_key}

        domain = inputs.get('domain', '')
        if not domain:
            raise IntegrationError("PredictLeads: domain is required")
        domain = domain.replace('https://', '').replace('http://', '').strip('/')
        endpoint = f"{base_endpoint}{domain}{url_suffix}"

        logger.info(f"PredictLeads API call: GET {endpoint}")

        try:
            response = await self.client.get(endpoint, headers=headers)
            if response.status_code == 429:
                raise RateLimitError("Rate limited by PredictLeads")
            if response.status_code in (401, 403):
                raise IntegrationError(f"PredictLeads authentication failed ({response.status_code})")
            if response.status_code == 404:
                return {'error': 'Company not found', 'domain': domain}
            if response.status_code >= 400:
                raise IntegrationError(f"PredictLeads API error: {response.status_code}")
            result = response.json()
            logger.info(f"PredictLeads: received signals for {domain}")
            return result
        except httpx.TimeoutException:
            raise IntegrationError("PredictLeads API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"PredictLeads API request failed: {str(e)}")

    async def _execute_brandfetch(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """Execute a BrandFetch API request. Domain appended to URL path. Returns logos, colors, fonts."""
        base_endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}'}

        domain = inputs.get('domain', '')
        if not domain:
            raise IntegrationError("BrandFetch: domain is required")
        domain = domain.replace('https://', '').replace('http://', '').strip('/')
        endpoint = f"{base_endpoint}{domain}"

        logger.info(f"BrandFetch API call: GET {endpoint}")

        try:
            response = await self.client.get(endpoint, headers=headers)
            if response.status_code == 429:
                raise RateLimitError("Rate limited by BrandFetch")
            if response.status_code in (401, 403):
                raise IntegrationError(f"BrandFetch authentication failed ({response.status_code})")
            if response.status_code == 404:
                return {'error': 'Brand not found', 'domain': domain}
            if response.status_code >= 400:
                raise IntegrationError(f"BrandFetch API error: {response.status_code}")
            result = response.json()
            logger.info(f"BrandFetch: got brand assets for {domain}")
            return result
        except httpx.TimeoutException:
            raise IntegrationError("BrandFetch API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"BrandFetch API request failed: {str(e)}")

    async def _execute_proxycurl(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """Execute a Proxycurl API request. Bearer token auth. LinkedIn profile/company lookups."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}'}

        url_value = inputs.get('url', '')
        if not url_value:
            raise IntegrationError("Proxycurl: LinkedIn URL is required")

        params = {'url': url_value}
        logger.info(f"Proxycurl API call: GET {endpoint} | URL: {url_value[:60]}")

        try:
            response = await self.client.get(endpoint, headers=headers, params=params)
            if response.status_code == 429:
                raise RateLimitError(f"Rate limited by Proxycurl. Retry after {response.headers.get('Retry-After', '60')}s")
            if response.status_code in (401, 403):
                raise IntegrationError(f"Proxycurl authentication failed ({response.status_code})")
            if response.status_code == 404:
                return {'error': 'Profile not found', 'url': url_value}
            if response.status_code >= 400:
                raise IntegrationError(f"Proxycurl API error: {response.status_code}")
            result = response.json()
            logger.info(f"Proxycurl response received for {integration_key}")
            return result
        except httpx.TimeoutException:
            raise IntegrationError("Proxycurl API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"Proxycurl API request failed: {str(e)}")

    async def _execute_humanlinker(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """
        Execute a Humanlinker API request.
        Generates AI-powered personalized icebreakers for cold outreach.
        """
        endpoint = integration['endpoint']

        headers = {
            'x-api-key': api_key,
            'Content-Type': 'application/json',
        }

        first_name = inputs.get('first_name', '')
        if not first_name:
            raise IntegrationError("Humanlinker: first_name is required")

        # Build request payload
        payload = {
            'first_name': first_name,
        }

        for key in ['last_name', 'company_name', 'job_title', 'linkedin_url']:
            value = inputs.get(key, '')
            if value:
                payload[key] = value

        logger.info(f"Humanlinker API call: POST {endpoint}")
        logger.info(f"Prospect: {first_name} {inputs.get('last_name', '')}")

        try:
            response = await self.client.post(
                endpoint,
                headers=headers,
                json=payload
            )

            if response.status_code == 429:
                retry_after = response.headers.get('Retry-After', '60')
                raise RateLimitError(f"Rate limited by Humanlinker. Retry after {retry_after}s")

            if response.status_code in (401, 403):
                logger.error(f"Humanlinker auth error: {response.status_code}")
                raise IntegrationError(f"Humanlinker authentication failed ({response.status_code}). Check your API key.")

            if response.status_code >= 400:
                error_text = response.text[:500]
                logger.error(f"Humanlinker API error: {response.status_code} - {error_text}")
                raise IntegrationError(f"Humanlinker API error: {response.status_code}")

            result = response.json()
            logger.info(f"Humanlinker icebreaker generated for {first_name}")

            return result

        except httpx.TimeoutException:
            raise IntegrationError("Humanlinker API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"Humanlinker API request failed: {str(e)}")

    async def _execute_abstractapi(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """
        Execute an Abstract API request.
        Abstract API uses api_key as a query parameter (not a header).
        Supports email validation, IP geolocation, and VAT validation.
        """
        endpoint = integration['endpoint']

        # Abstract API authenticates via query param, not header
        params = {
            'api_key': api_key,
        }

        # Add input params
        for key in integration['input_keys']:
            value = inputs.get(key, '')
            if value:
                params[key] = value
            elif key in ['email', 'ip_address', 'vat_number']:
                raise IntegrationError(f"Abstract API: {key} is required")

        action = integration_key.split('.')[1] if '.' in integration_key else integration_key
        logger.info(f"Abstract API call: GET {endpoint} (action: {action})")

        try:
            response = await self.client.get(
                endpoint,
                params=params
            )

            if response.status_code == 429:
                retry_after = response.headers.get('Retry-After', '60')
                raise RateLimitError(f"Rate limited by Abstract API. Retry after {retry_after}s")

            if response.status_code in (401, 403):
                logger.error(f"Abstract API auth error: {response.status_code}")
                raise IntegrationError(f"Abstract API authentication failed ({response.status_code}). Check your API key.")

            if response.status_code == 422:
                error_text = response.text[:500]
                logger.error(f"Abstract API validation error: {error_text}")
                raise IntegrationError(f"Abstract API: invalid input — {error_text}")

            if response.status_code >= 400:
                error_text = response.text[:500]
                logger.error(f"Abstract API error: {response.status_code} - {error_text}")
                raise IntegrationError(f"Abstract API error: {response.status_code}")

            result = response.json()

            # Check for API-level errors
            if isinstance(result, dict) and 'error' in result:
                error_msg = result['error'].get('message', 'Unknown error') if isinstance(result['error'], dict) else str(result['error'])
                raise IntegrationError(f"Abstract API error: {error_msg}")

            logger.info(f"Abstract API response received for {action}")

            return result

        except httpx.TimeoutException:
            raise IntegrationError("Abstract API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"Abstract API request failed: {str(e)}")

    async def _execute_hyperise(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """
        Execute a Hyperise API request.
        Hyperise uses Bearer token authentication.
        Generates a personalized image with prospect data embedded in a template.
        """
        endpoint = integration['endpoint']

        headers = {
            'Authorization': f'Bearer {api_key}',
            'Content-Type': 'application/json',
        }

        first_name = inputs.get('first_name', '')
        if not first_name:
            raise IntegrationError("Hyperise: first_name is required")

        # Build personalisation payload
        personalisation = {
            'first_name': first_name,
        }

        # Add optional fields
        for key in ['last_name', 'company_name', 'job_title', 'website']:
            value = inputs.get(key, '')
            if value:
                personalisation[key] = value

        payload = {
            'personalisation': personalisation,
        }

        logger.info(f"Hyperise API call: POST {endpoint}")
        logger.info(f"Personalisation fields: {list(personalisation.keys())}")

        try:
            response = await self.client.post(
                endpoint,
                headers=headers,
                json=payload
            )

            # Check for rate limiting
            if response.status_code == 429:
                retry_after = response.headers.get('Retry-After', '60')
                raise RateLimitError(f"Rate limited by Hyperise. Retry after {retry_after}s")

            # Check for auth errors
            if response.status_code in (401, 403):
                logger.error(f"Hyperise auth error: {response.status_code}")
                raise IntegrationError(f"Hyperise authentication failed ({response.status_code}). Check your API token.")

            # Check for other errors
            if response.status_code >= 400:
                error_text = response.text[:500]
                logger.error(f"Hyperise API error: {response.status_code} - {error_text}")
                raise IntegrationError(f"Hyperise API error: {response.status_code}")

            # Parse response
            result = response.json()

            logger.info(f"Hyperise image generated: {result.get('image_url', 'N/A')[:60]}")

            return result

        except httpx.TimeoutException:
            raise IntegrationError("Hyperise API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"Hyperise API request failed: {str(e)}")

    async def _execute_numverify(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """
        Execute a Numverify API request.
        Numverify uses 'apikey' header authentication (via APILayer).
        Returns phone validation, carrier, line type, and location data.
        """
        endpoint = integration['endpoint']

        headers = {
            'apikey': api_key,
        }

        number = inputs.get('number', '')
        if not number:
            raise IntegrationError("Numverify: phone number is required")

        # Strip common formatting characters
        number = number.replace(' ', '').replace('-', '').replace('(', '').replace(')', '').replace('+', '')

        params = {
            'number': number,
        }

        # Add optional country code
        country_code = inputs.get('country_code', '')
        if country_code:
            params['country_code'] = country_code.upper()

        logger.info(f"Numverify API call: GET {endpoint}")
        logger.info(f"Number: {number[:4]}***")

        try:
            response = await self.client.get(
                endpoint,
                headers=headers,
                params=params
            )

            # Check for rate limiting
            if response.status_code == 429:
                retry_after = response.headers.get('Retry-After', '60')
                raise RateLimitError(f"Rate limited by Numverify. Retry after {retry_after}s")

            # Check for auth errors
            if response.status_code in (401, 403):
                logger.error(f"Numverify auth error: {response.status_code}")
                raise IntegrationError(f"Numverify authentication failed ({response.status_code}). Check your API key.")

            # Check for other errors
            if response.status_code >= 400:
                error_text = response.text[:500]
                logger.error(f"Numverify API error: {response.status_code} - {error_text}")
                raise IntegrationError(f"Numverify API error: {response.status_code}")

            # Parse response
            result = response.json()

            # Check for API-level errors
            if isinstance(result, dict) and 'error' in result:
                error_info = result['error']
                error_msg = error_info.get('info', 'Unknown error') if isinstance(error_info, dict) else str(error_info)
                logger.error(f"Numverify API returned error: {error_msg}")
                raise IntegrationError(f"Numverify error: {error_msg}")

            logger.info(f"Numverify response: valid={result.get('valid')}, line_type={result.get('line_type', 'unknown')}")

            return result

        except httpx.TimeoutException:
            raise IntegrationError("Numverify API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"Numverify API request failed: {str(e)}")

    async def _execute_wappalyzer(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """
        Execute a Wappalyzer API request.
        Wappalyzer uses x-api-key header authentication.
        Returns detected technologies for a given website URL.
        """
        endpoint = integration['endpoint']

        headers = {
            'x-api-key': api_key,
        }

        # Wappalyzer expects 'url' as a query param
        url_value = inputs.get('url', '')
        if not url_value:
            raise IntegrationError("Wappalyzer: URL is required")

        # Ensure URL has a scheme
        if not url_value.startswith('http://') and not url_value.startswith('https://'):
            url_value = f'https://{url_value}'

        params = {
            'urls': url_value,
        }

        logger.info(f"Wappalyzer API call: GET {endpoint}")
        logger.info(f"URL to analyze: {url_value[:80]}")

        try:
            response = await self.client.get(
                endpoint,
                headers=headers,
                params=params
            )

            # Check for rate limiting
            if response.status_code == 429:
                retry_after = response.headers.get('Retry-After', '60')
                raise RateLimitError(f"Rate limited by Wappalyzer. Retry after {retry_after}s")

            # Check for auth errors
            if response.status_code in (401, 403):
                logger.error(f"Wappalyzer auth error: {response.status_code}")
                raise IntegrationError(f"Wappalyzer authentication failed ({response.status_code}). Check your API key.")

            # Check for other errors
            if response.status_code >= 400:
                error_text = response.text[:500]
                logger.error(f"Wappalyzer API error: {response.status_code} - {error_text}")
                raise IntegrationError(f"Wappalyzer API error: {response.status_code}")

            # Parse response
            result = response.json()

            # Wappalyzer returns an array — take first item if present
            if isinstance(result, list) and len(result) > 0:
                result = result[0]

            logger.info(f"Wappalyzer response received, technologies: {len(result.get('technologies', []))}")

            return result

        except httpx.TimeoutException:
            raise IntegrationError("Wappalyzer API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"Wappalyzer API request failed: {str(e)}")

    async def _execute_piloterr(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """
        Execute a Piloterr API request.
        Piloterr uses x-api-key header authentication.
        All endpoints use GET with query parameters.
        """
        endpoint = integration['endpoint']

        headers = {
            'x-api-key': api_key,
            'Content-Type': 'application/json',
        }

        # Build query params from inputs, only include non-empty values
        params = {}
        for key in integration['input_keys']:
            value = inputs.get(key, '')
            if value:
                params[key] = value

        logger.info(f"Piloterr API call: GET {endpoint}")
        logger.info(f"Integration: {integration_key}, params: {list(params.keys())}")

        try:
            response = await self.client.get(
                endpoint,
                headers=headers,
                params=params
            )

            # Check for rate limiting
            if response.status_code == 429:
                retry_after = response.headers.get('Retry-After', '60')
                raise RateLimitError(f"Rate limited by Piloterr. Retry after {retry_after}s")

            # Check for auth errors
            if response.status_code in (401, 403):
                logger.error(f"Piloterr auth error: {response.status_code}")
                raise IntegrationError(f"Piloterr authentication failed ({response.status_code}). Check your API key.")

            # Check for not found
            if response.status_code == 404:
                logger.info(f"Piloterr: not found for {integration_key}")
                return {'error': 'Not found', 'query': params.get('query', '')}

            # Check for other errors
            if response.status_code >= 400:
                error_text = response.text[:500]
                logger.error(f"Piloterr API error: {response.status_code} - {error_text}")
                raise IntegrationError(f"Piloterr API error: {response.status_code}")

            # Parse response
            result = response.json()

            # Check for API-level errors
            if isinstance(result, dict) and result.get('error'):
                error_msg = result.get('error', 'Unknown error')
                logger.error(f"Piloterr API returned error: {error_msg}")
                raise IntegrationError(f"Piloterr error: {error_msg}")

            logger.info(f"Piloterr response received for {integration_key}")

            return result

        except httpx.TimeoutException:
            raise IntegrationError("Piloterr API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"Piloterr API request failed: {str(e)}")

    # ===================== Serper.dev =====================
    async def _execute_serperdev(self, integration_key, integration, inputs, api_key):
        """Serper.dev: Google SERP API. POST with JSON body."""
        endpoint = integration['endpoint']
        headers = {'X-API-KEY': api_key, 'Content-Type': 'application/json'}
        q = inputs.get('q', '')
        if not q: raise IntegrationError("Serper.dev: search query (q) is required")
        payload = {'q': q}
        if inputs.get('gl'): payload['gl'] = inputs['gl']
        if inputs.get('num'): payload['num'] = int(inputs['num'])
        logger.info(f"Serper.dev call: POST {endpoint} | q={q[:50]}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Serper.dev")
            if response.status_code in (401, 403): raise IntegrationError(f"Serper.dev auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Serper.dev error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Serper.dev timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Serper.dev failed: {str(e)}")

    # ===================== SerpAPI =====================
    async def _execute_serpapi(self, integration_key, integration, inputs, api_key):
        """SerpAPI: Google SERP API. GET with query params."""
        q = inputs.get('q', '')
        if not q: raise IntegrationError("SerpAPI: search query (q) is required")
        params = {'q': q, 'api_key': api_key, 'engine': 'google'}
        if inputs.get('location'): params['location'] = inputs['location']
        if inputs.get('num'): params['num'] = inputs['num']
        logger.info(f"SerpAPI call: GET serpapi.com/search | q={q[:50]}")
        try:
            response = await self.client.get('https://serpapi.com/search', params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by SerpAPI")
            if response.status_code in (401, 403): raise IntegrationError(f"SerpAPI auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"SerpAPI error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("SerpAPI timed out")
        except httpx.RequestError as e: raise IntegrationError(f"SerpAPI failed: {str(e)}")

    # ===================== ipinfo.io =====================
    async def _execute_ipinfo(self, integration_key, integration, inputs, api_key):
        """ipinfo.io: IP geolocation + company detection."""
        ip = inputs.get('ip', '')
        if not ip: raise IntegrationError("ipinfo: IP address is required")
        endpoint = f"https://ipinfo.io/{ip}"
        headers = {'Authorization': f'Bearer {api_key}'}
        logger.info(f"ipinfo call: GET {endpoint}")
        try:
            response = await self.client.get(endpoint, headers=headers)
            if response.status_code == 429: raise RateLimitError("Rate limited by ipinfo")
            if response.status_code in (401, 403): raise IntegrationError(f"ipinfo auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"ipinfo error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("ipinfo timed out")
        except httpx.RequestError as e: raise IntegrationError(f"ipinfo failed: {str(e)}")

    # ===================== ip-api.com =====================
    async def _execute_ipapi(self, integration_key, integration, inputs):
        """ip-api.com: Free IP geolocation. No auth needed for basic tier."""
        ip = inputs.get('ip', '')
        if not ip: raise IntegrationError("ip-api: IP address is required")
        endpoint = f"http://ip-api.com/json/{ip}?fields=status,message,continent,country,countryCode,region,regionName,city,zip,lat,lon,timezone,isp,org,as,query"
        logger.info(f"ip-api call: GET {endpoint[:50]}***")
        try:
            response = await self.client.get(endpoint)
            if response.status_code == 429: raise RateLimitError("Rate limited by ip-api")
            if response.status_code >= 400: raise IntegrationError(f"ip-api error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("ip-api timed out")
        except httpx.RequestError as e: raise IntegrationError(f"ip-api failed: {str(e)}")

    # ===================== IP2Location =====================
    async def _execute_ip2location(self, integration_key, integration, inputs, api_key):
        """IP2Location: IP geolocation + proxy detection."""
        ip = inputs.get('ip', '')
        if not ip: raise IntegrationError("IP2Location: IP address is required")
        params = {'key': api_key, 'ip': ip, 'format': 'json'}
        logger.info(f"IP2Location call: GET api.ip2location.io | ip={ip}")
        try:
            response = await self.client.get('https://api.ip2location.io/', params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by IP2Location")
            if response.status_code in (401, 403): raise IntegrationError(f"IP2Location auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"IP2Location error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("IP2Location timed out")
        except httpx.RequestError as e: raise IntegrationError(f"IP2Location failed: {str(e)}")

    # ===================== Kickbox =====================
    async def _execute_kickbox(self, integration_key, integration, inputs, api_key):
        """Kickbox: Email verification. API key as query param."""
        email = inputs.get('email', '')
        if not email: raise IntegrationError("Kickbox: email is required")
        params = {'email': email, 'apikey': api_key}
        logger.info(f"Kickbox call: GET api.kickbox.com/v2/verify | {email[:20]}***")
        try:
            response = await self.client.get('https://api.kickbox.com/v2/verify', params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by Kickbox")
            if response.status_code in (401, 403): raise IntegrationError(f"Kickbox auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Kickbox error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Kickbox timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Kickbox failed: {str(e)}")

    # ===================== Emailable =====================
    async def _execute_emailable(self, integration_key, integration, inputs, api_key):
        """Emailable: Email verification. API key as query param."""
        email = inputs.get('email', '')
        if not email: raise IntegrationError("Emailable: email is required")
        params = {'email': email, 'api_key': api_key}
        logger.info(f"Emailable call: GET api.emailable.com/v1/verify | {email[:20]}***")
        try:
            response = await self.client.get('https://api.emailable.com/v1/verify', params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by Emailable")
            if response.status_code in (401, 403): raise IntegrationError(f"Emailable auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Emailable error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Emailable timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Emailable failed: {str(e)}")

    # ===================== DeBounce =====================
    async def _execute_debounce(self, integration_key, integration, inputs, api_key):
        """DeBounce: Email verification + disposable detection."""
        email = inputs.get('email', '')
        if not email: raise IntegrationError("DeBounce: email is required")
        params = {'email': email, 'api': api_key}
        logger.info(f"DeBounce call: GET api.debounce.io/v1/ | {email[:20]}***")
        try:
            response = await self.client.get('https://api.debounce.io/v1/', params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by DeBounce")
            if response.status_code in (401, 403): raise IntegrationError(f"DeBounce auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"DeBounce error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("DeBounce timed out")
        except httpx.RequestError as e: raise IntegrationError(f"DeBounce failed: {str(e)}")

    # ===================== MillionVerifier =====================
    async def _execute_millionverifier(self, integration_key, integration, inputs, api_key):
        """MillionVerifier: Fast email verification."""
        email = inputs.get('email', '')
        if not email: raise IntegrationError("MillionVerifier: email is required")
        params = {'email': email, 'api': api_key}
        logger.info(f"MillionVerifier call: GET api.millionverifier.com | {email[:20]}***")
        try:
            response = await self.client.get('https://api.millionverifier.com/api/v3/', params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by MillionVerifier")
            if response.status_code in (401, 403): raise IntegrationError(f"MillionVerifier auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"MillionVerifier error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("MillionVerifier timed out")
        except httpx.RequestError as e: raise IntegrationError(f"MillionVerifier failed: {str(e)}")

    # ===================== EmailListVerify =====================
    async def _execute_emaillistverify(self, integration_key, integration, inputs, api_key):
        """EmailListVerify: Email verification + list cleaning."""
        email = inputs.get('email', '')
        if not email: raise IntegrationError("EmailListVerify: email is required")
        params = {'email': email, 'secret': api_key}
        logger.info(f"EmailListVerify call: GET apps.emaillistverify.com | {email[:20]}***")
        try:
            response = await self.client.get('https://apps.emaillistverify.com/api/verifyEmail', params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by EmailListVerify")
            if response.status_code in (401, 403): raise IntegrationError(f"EmailListVerify auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"EmailListVerify error: {response.status_code}")
            # EmailListVerify may return plain text result
            try:
                return response.json()
            except Exception:
                return {'result': response.text.strip(), 'email': email}
        except httpx.TimeoutException: raise IntegrationError("EmailListVerify timed out")
        except httpx.RequestError as e: raise IntegrationError(f"EmailListVerify failed: {str(e)}")

    # ===================== BuiltWith =====================
    async def _execute_builtwith(self, integration_key, integration, inputs, api_key):
        """BuiltWith: Deep technology detection for any domain."""
        domain = inputs.get('domain', '')
        if not domain: raise IntegrationError("BuiltWith: domain is required")
        domain = domain.replace('https://', '').replace('http://', '').strip('/')
        params = {'KEY': api_key, 'LOOKUP': domain}
        logger.info(f"BuiltWith call: GET api.builtwith.com | {domain}")
        try:
            response = await self.client.get('https://api.builtwith.com/v21/api.json', params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by BuiltWith")
            if response.status_code in (401, 403): raise IntegrationError(f"BuiltWith auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"BuiltWith error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("BuiltWith timed out")
        except httpx.RequestError as e: raise IntegrationError(f"BuiltWith failed: {str(e)}")

    # ===================== Bannerbear =====================
    async def _execute_bannerbear(self, integration_key, integration, inputs, api_key):
        """Bannerbear: Auto-generate images from templates."""
        template = inputs.get('template', '')
        modifications = inputs.get('modifications', '[]')
        if not template: raise IntegrationError("Bannerbear: template ID is required")
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        import json as json_mod
        try:
            mods = json_mod.loads(modifications) if isinstance(modifications, str) else modifications
        except Exception:
            raise IntegrationError("Bannerbear: modifications must be valid JSON")
        payload = {'template': template, 'modifications': mods}
        logger.info(f"Bannerbear call: POST api.bannerbear.com/v2/images | template={template[:20]}")
        try:
            response = await self.client.post('https://api.bannerbear.com/v2/images', headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Bannerbear")
            if response.status_code in (401, 403): raise IntegrationError(f"Bannerbear auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Bannerbear error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Bannerbear timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Bannerbear failed: {str(e)}")

    # ===================== PDF.co =====================
    async def _execute_pdfco(self, integration_key, integration, inputs, api_key):
        """PDF.co: HTML/URL to PDF conversion."""
        url = inputs.get('url', '')
        if not url: raise IntegrationError("PDF.co: URL or HTML is required")
        headers = {'x-api-key': api_key, 'Content-Type': 'application/json'}
        payload = {'url': url}
        if inputs.get('name'): payload['name'] = inputs['name']
        logger.info(f"PDF.co call: POST api.pdf.co | url={url[:50]}")
        try:
            response = await self.client.post('https://api.pdf.co/v1/pdf/convert/from/url', headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by PDF.co")
            if response.status_code in (401, 403): raise IntegrationError(f"PDF.co auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"PDF.co error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("PDF.co timed out")
        except httpx.RequestError as e: raise IntegrationError(f"PDF.co failed: {str(e)}")

    # ===================== Resend =====================
    async def _execute_resend(self, integration_key, integration, inputs, api_key):
        """Resend: Send transactional email."""
        from_email = inputs.get('from', '')
        to_email = inputs.get('to', '')
        subject = inputs.get('subject', '')
        html = inputs.get('html', '')
        if not from_email or not to_email or not subject:
            raise IntegrationError("Resend: from, to, and subject are required")
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        payload = {'from': from_email, 'to': [to_email], 'subject': subject, 'html': html}
        logger.info(f"Resend call: POST api.resend.com/emails | to={to_email[:20]}***")
        try:
            response = await self.client.post('https://api.resend.com/emails', headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Resend")
            if response.status_code in (401, 403): raise IntegrationError(f"Resend auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Resend error: {response.status_code} - {response.text}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Resend timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Resend failed: {str(e)}")

    # ===================== SendGrid =====================
    async def _execute_sendgrid(self, integration_key, integration, inputs, api_key):
        """SendGrid: Send transactional email."""
        from_email = inputs.get('from_email', '')
        to_email = inputs.get('to_email', '')
        subject = inputs.get('subject', '')
        html_content = inputs.get('html_content', '')
        if not from_email or not to_email or not subject:
            raise IntegrationError("SendGrid: from_email, to_email, and subject are required")
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        payload = {
            'personalizations': [{'to': [{'email': to_email}]}],
            'from': {'email': from_email},
            'subject': subject,
            'content': [{'type': 'text/html', 'value': html_content}]
        }
        logger.info(f"SendGrid call: POST api.sendgrid.com | to={to_email[:20]}***")
        try:
            response = await self.client.post('https://api.sendgrid.com/v3/mail/send', headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by SendGrid")
            if response.status_code in (401, 403): raise IntegrationError(f"SendGrid auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"SendGrid error: {response.status_code} - {response.text}")
            # SendGrid returns 202 with empty body on success
            if response.status_code == 202: return {'status': 'sent', 'to': to_email}
            return response.json() if response.text else {'status': 'sent', 'to': to_email}
        except httpx.TimeoutException: raise IntegrationError("SendGrid timed out")
        except httpx.RequestError as e: raise IntegrationError(f"SendGrid failed: {str(e)}")

    # ===================== Mailgun =====================
    async def _execute_mailgun(self, integration_key, integration, inputs, api_key):
        """Mailgun: Send email via API. Uses Basic auth with api: prefix."""
        mg_domain = inputs.get('domain', '')
        from_addr = inputs.get('from', '')
        to_addr = inputs.get('to', '')
        subject = inputs.get('subject', '')
        html = inputs.get('html', '')
        if not mg_domain or not from_addr or not to_addr or not subject:
            raise IntegrationError("Mailgun: domain, from, to, and subject are required")
        import base64
        auth_str = base64.b64encode(f"api:{api_key}".encode()).decode()
        headers = {'Authorization': f'Basic {auth_str}'}
        endpoint = f"https://api.mailgun.net/v3/{mg_domain}/messages"
        data = {'from': from_addr, 'to': [to_addr], 'subject': subject, 'html': html}
        logger.info(f"Mailgun call: POST {endpoint[:50]} | to={to_addr[:20]}***")
        try:
            response = await self.client.post(endpoint, headers=headers, data=data)
            if response.status_code == 429: raise RateLimitError("Rate limited by Mailgun")
            if response.status_code in (401, 403): raise IntegrationError(f"Mailgun auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Mailgun error: {response.status_code} - {response.text}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Mailgun timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Mailgun failed: {str(e)}")

    # ===================== Postmark =====================
    async def _execute_postmark(self, integration_key, integration, inputs, api_key):
        """Postmark: Send transactional email. Server token in header."""
        from_email = inputs.get('From', '')
        to_email = inputs.get('To', '')
        subject = inputs.get('Subject', '')
        html_body = inputs.get('HtmlBody', '')
        if not from_email or not to_email or not subject:
            raise IntegrationError("Postmark: From, To, and Subject are required")
        headers = {
            'X-Postmark-Server-Token': api_key,
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        }
        payload = {'From': from_email, 'To': to_email, 'Subject': subject, 'HtmlBody': html_body}
        logger.info(f"Postmark call: POST api.postmarkapp.com/email | to={to_email[:20]}***")
        try:
            response = await self.client.post('https://api.postmarkapp.com/email', headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Postmark")
            if response.status_code in (401, 403): raise IntegrationError(f"Postmark auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Postmark error: {response.status_code} - {response.text}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Postmark timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Postmark failed: {str(e)}")

    # ===================== Apollo.io =====================
    async def _execute_apollo(self, integration_key, integration, inputs, api_key):
        """Apollo.io: B2B sales intelligence — person enrichment and people search."""
        endpoint = integration['endpoint']
        headers = {'X-Api-Key': api_key, 'Content-Type': 'application/json'}
        action = integration_key.split('.')[-1]

        if action == 'enrich_person':
            email = inputs.get('email', '')
            if not email: raise IntegrationError("Apollo: email is required")
            payload = {'email': email}
        elif action == 'search_people':
            payload = {}
            if inputs.get('person_titles'):
                payload['person_titles'] = [t.strip() for t in inputs['person_titles'].split(',')]
            if inputs.get('q_organization_domains'):
                payload['q_organization_domains'] = inputs['q_organization_domains']
            if inputs.get('person_locations'):
                payload['person_locations'] = [l.strip() for l in inputs['person_locations'].split(',')]
        else:
            raise IntegrationError(f"Apollo: unknown action {action}")

        logger.info(f"Apollo call: POST {endpoint} | action={action}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Apollo")
            if response.status_code in (401, 403): raise IntegrationError(f"Apollo auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Apollo error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Apollo timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Apollo failed: {str(e)}")

    # ===================== RocketReach =====================
    async def _execute_rocketreach(self, integration_key, integration, inputs, api_key):
        """RocketReach: Email + phone finder by name and company."""
        name = inputs.get('name', '')
        employer = inputs.get('current_employer', '')
        if not name or not employer: raise IntegrationError("RocketReach: name and current_employer are required")
        headers = {'Api-Key': api_key}
        params = {'name': name, 'current_employer': employer}
        logger.info(f"RocketReach call: GET lookupProfile | {name} @ {employer}")
        try:
            response = await self.client.get('https://api.rocketreach.co/v2/api/lookupProfile', headers=headers, params=params)
            if response.status_code == 429: raise RateLimitError("Rate limited by RocketReach")
            if response.status_code in (401, 403): raise IntegrationError(f"RocketReach auth failed ({response.status_code})")
            if response.status_code == 404: return {'error': 'Person not found', 'inputs': inputs}
            if response.status_code >= 400: raise IntegrationError(f"RocketReach error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("RocketReach timed out")
        except httpx.RequestError as e: raise IntegrationError(f"RocketReach failed: {str(e)}")

    # ===================== FullContact =====================
    async def _execute_fullcontact(self, integration_key, integration, inputs, api_key):
        """FullContact: Identity resolution — person and company enrichment."""
        endpoint = integration['endpoint']
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        action = integration_key.split('.')[-1]

        if action == 'enrich_person':
            email = inputs.get('email', '')
            if not email: raise IntegrationError("FullContact: email is required")
            payload = {'email': email}
        elif action == 'enrich_company':
            domain = inputs.get('domain', '')
            if not domain: raise IntegrationError("FullContact: domain is required")
            domain = domain.replace('https://', '').replace('http://', '').strip('/')
            payload = {'domain': domain}
        else:
            raise IntegrationError(f"FullContact: unknown action {action}")

        logger.info(f"FullContact call: POST {endpoint} | action={action}")
        try:
            response = await self.client.post(endpoint, headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by FullContact")
            if response.status_code in (401, 403): raise IntegrationError(f"FullContact auth failed ({response.status_code})")
            if response.status_code == 404: return {'error': 'Not found', 'inputs': inputs}
            if response.status_code >= 400: raise IntegrationError(f"FullContact error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("FullContact timed out")
        except httpx.RequestError as e: raise IntegrationError(f"FullContact failed: {str(e)}")

    # ===================== Icypeas =====================
    async def _execute_icypeas(self, integration_key, integration, inputs, api_key):
        """Icypeas: Email finder from name + domain."""
        first_name = inputs.get('first_name', '')
        last_name = inputs.get('last_name', '')
        domain = inputs.get('domain', '')
        if not first_name or not last_name or not domain:
            raise IntegrationError("Icypeas: first_name, last_name, and domain are required")
        domain = domain.replace('https://', '').replace('http://', '').strip('/')
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        payload = {'first_name': first_name, 'last_name': last_name, 'domain_name': domain}
        logger.info(f"Icypeas call: POST email-search | {first_name} {last_name} @ {domain}")
        try:
            response = await self.client.post('https://app.icypeas.com/api/email-search', headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Icypeas")
            if response.status_code in (401, 403): raise IntegrationError(f"Icypeas auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Icypeas error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Icypeas timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Icypeas failed: {str(e)}")

    # ===================== Skrapp.io =====================
    async def _execute_skrapp(self, integration_key, integration, inputs, api_key):
        """Skrapp.io: Email finder from name + domain."""
        first_name = inputs.get('first_name', '')
        last_name = inputs.get('last_name', '')
        domain = inputs.get('domain', '')
        if not first_name or not last_name or not domain:
            raise IntegrationError("Skrapp: first_name, last_name, and domain are required")
        domain = domain.replace('https://', '').replace('http://', '').strip('/')
        headers = {'X-Access-Key': api_key, 'Content-Type': 'application/json'}
        payload = {'first_name': first_name, 'last_name': last_name, 'domain': domain}
        logger.info(f"Skrapp call: POST api.skrapp.io | {first_name} {last_name} @ {domain}")
        try:
            response = await self.client.post('https://api.skrapp.io/api/v2/find', headers=headers, json=payload)
            if response.status_code == 429: raise RateLimitError("Rate limited by Skrapp")
            if response.status_code in (401, 403): raise IntegrationError(f"Skrapp auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"Skrapp error: {response.status_code}")
            return response.json()
        except httpx.TimeoutException: raise IntegrationError("Skrapp timed out")
        except httpx.RequestError as e: raise IntegrationError(f"Skrapp failed: {str(e)}")

    # ===================== PageSpeed Insights =====================
    async def _execute_pagespeed(self, integration_key, integration, inputs, api_key):
        """Google PageSpeed Insights: Website performance analysis (free)."""
        url = inputs.get('url', '')
        if not url: raise IntegrationError("PageSpeed: URL is required")
        params = {'url': url, 'key': api_key}
        if inputs.get('strategy'): params['strategy'] = inputs['strategy']
        logger.info(f"PageSpeed call: GET pagespeedonline | url={url[:50]}")
        try:
            response = await self.client.get('https://www.googleapis.com/pagespeedonline/v5/runPagespeed', params=params, timeout=60.0)
            if response.status_code == 429: raise RateLimitError("Rate limited by PageSpeed")
            if response.status_code in (401, 403): raise IntegrationError(f"PageSpeed auth failed ({response.status_code})")
            if response.status_code >= 400: raise IntegrationError(f"PageSpeed error: {response.status_code}")
            data = response.json()
            # Extract key metrics for cleaner output
            result = {'url': url}
            if 'lighthouseResult' in data:
                cats = data['lighthouseResult'].get('categories', {})
                result['scores'] = {k: v.get('score', 0) for k, v in cats.items()}
                audits = data['lighthouseResult'].get('audits', {})
                for metric in ['first-contentful-paint', 'largest-contentful-paint', 'interactive', 'speed-index', 'total-blocking-time', 'cumulative-layout-shift']:
                    if metric in audits:
                        result[metric] = audits[metric].get('displayValue', '')
            return result
        except httpx.TimeoutException: raise IntegrationError("PageSpeed timed out (analysis can take up to 60s)")
        except httpx.RequestError as e: raise IntegrationError(f"PageSpeed failed: {str(e)}")

    # ===================== VirusTotal =====================
    async def _execute_virustotal(self, integration_key, integration, inputs, api_key):
        """VirusTotal: URL scanning and domain threat reports."""
        headers = {'x-apikey': api_key}
        action = integration_key.split('.')[-1]

        if action == 'scan_url':
            url = inputs.get('url', '')
            if not url: raise IntegrationError("VirusTotal: URL is required")
            logger.info(f"VirusTotal call: POST urls | url={url[:50]}")
            try:
                response = await self.client.post(
                    'https://www.virustotal.com/api/v3/urls',
                    headers={**headers, 'Content-Type': 'application/x-www-form-urlencoded'},
                    data={'url': url}
                )
                if response.status_code == 429: raise RateLimitError("Rate limited by VirusTotal")
                if response.status_code in (401, 403): raise IntegrationError(f"VirusTotal auth failed ({response.status_code})")
                if response.status_code >= 400: raise IntegrationError(f"VirusTotal error: {response.status_code}")
                return response.json()
            except httpx.TimeoutException: raise IntegrationError("VirusTotal timed out")
            except httpx.RequestError as e: raise IntegrationError(f"VirusTotal failed: {str(e)}")

        elif action == 'get_domain_report':
            domain = inputs.get('domain', '')
            if not domain: raise IntegrationError("VirusTotal: domain is required")
            domain = domain.replace('https://', '').replace('http://', '').strip('/')
            logger.info(f"VirusTotal call: GET domains/{domain}")
            try:
                response = await self.client.get(f'https://www.virustotal.com/api/v3/domains/{domain}', headers=headers)
                if response.status_code == 429: raise RateLimitError("Rate limited by VirusTotal")
                if response.status_code in (401, 403): raise IntegrationError(f"VirusTotal auth failed ({response.status_code})")
                if response.status_code == 404: return {'error': 'Domain not found', 'domain': domain}
                if response.status_code >= 400: raise IntegrationError(f"VirusTotal error: {response.status_code}")
                return response.json()
            except httpx.TimeoutException: raise IntegrationError("VirusTotal timed out")
            except httpx.RequestError as e: raise IntegrationError(f"VirusTotal failed: {str(e)}")
        else:
            raise IntegrationError(f"VirusTotal: unknown action {action}")

    async def _execute_google_slides(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        input_mappings: Dict[str, Dict[str, Any]],
        row_data: Dict[str, Any]
    ) -> Dict[str, Any]:
        """
        Execute Google Slides presentation creation.
        
        Google Slides uses OAuth and has special input handling:
        - _template_id: Static value from mapping
        - _folder_id: Static value from mapping
        - _title: Template string that needs resolution
        - Other placeholders: Dynamic mappings to row columns
        """
        logger.info(f"Executing Google Slides integration: {integration_key}")
        
        # Extract connection_id and user_id from task context
        # These should be available from the handler via input_mappings metadata
        connection_id = input_mappings.get('__connection_id__')
        user_id = input_mappings.get('__user_id__')
        
        if not connection_id or not user_id:
            raise IntegrationError("Missing connection_id or user_id for Google Slides integration")
        
        # Extract core inputs
        template_mapping = input_mappings.get('_template_id', {})
        folder_mapping = input_mappings.get('_folder_id', {})
        title_mapping = input_mappings.get('_title', {})
        
        # Get static values
        template_id = template_mapping.get('staticValue')
        folder_id = folder_mapping.get('staticValue')
        title_template = title_mapping.get('template', '')
        
        if not template_id:
            raise IntegrationError("Missing template_id for Google Slides")
        if not title_template:
            raise IntegrationError("Missing title template for Google Slides")
        
        logger.info(f"Template ID: {template_id}")
        logger.info(f"Folder ID: {folder_id}")
        logger.info(f"Title template: {title_template}")
        
        # Resolve title template
        title = self._resolve_template(title_template, row_data)
        logger.info(f"Resolved title: {title}")
        
        # Extract placeholder mappings (all keys except _ prefixed ones and metadata)
        placeholder_values = {}
        for key, mapping in input_mappings.items():
            if key.startswith('_') or key.startswith('__'):
                continue  # Skip core inputs and metadata
            
            if isinstance(mapping, dict):
                # Resolve placeholder value from row data
                value = self._resolve_input_value(mapping, row_data)
                if value:
                    placeholder_values[key] = value
                    logger.info(f"Placeholder {key} -> {value[:50]}..." if len(value) > 50 else f"Placeholder {key} -> {value}")
                else:
                    # Empty string for missing values
                    placeholder_values[key] = ''
                    logger.info(f"Placeholder {key} -> (empty)")
        
        logger.info(f"Resolved {len(placeholder_values)} placeholders")
        
        # Call Google Slides service
        try:
            result = await self.google_slides_service.create_presentation(
                connection_id=connection_id,
                user_id=user_id,
                template_id=template_id,
                title=title,
                folder_id=folder_id,
                placeholder_values=placeholder_values
            )
            
            logger.info(f"✅ Google Slides presentation created: {result.get('presentation_url')}")
            return result
            
        except Exception as e:
            logger.error(f"Failed to create Google Slides presentation: {e}")
            raise IntegrationError(f"Google Slides error: {str(e)}")
    
    def _resolve_template(self, template: str, row_data: Dict[str, Any]) -> str:
        """
        Resolve a template string with {{column}} references
        
        Args:
            template: Template string with {{column}} or {{column.path}} syntax
            row_data: Row data dictionary
            
        Returns:
            Resolved string with placeholders replaced
        """
        if not template:
            return ''
        
        # Find all {{variable}} patterns
        pattern = r'\{\{([^}]+)\}\}'
        
        def replace_match(match):
            column_ref = match.group(1).strip()
            
            # Handle nested paths (e.g., company.name)
            parts = column_ref.split('.')
            value = row_data
            
            for part in parts:
                if isinstance(value, dict):
                    value = value.get(part)
                    # Unwrap {value, sources} wrapper
                    if isinstance(value, dict) and 'value' in value:
                        value = value['value']
                else:
                    return match.group(0)  # Return original if path fails
                
                if value is None:
                    return ''
            
            # Convert to string
            if isinstance(value, (str, int, float, bool)):
                return str(value)
            elif value is None:
                return ''
            else:
                return str(value)  # JSON stringify for complex objects
        
        return re.sub(pattern, replace_match, template)

    async def _execute_google_sheets(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        input_mappings: Dict[str, Dict[str, Any]],
        row_data: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Execute Google Sheets integrations (lookup, append, update)."""
        from googleapiclient.discovery import build
        
        logger.info(f"Executing Google Sheets integration: {integration_key}")
        
        connection_id = input_mappings.get('__connection_id__')
        user_id = input_mappings.get('__user_id__')
        
        if not connection_id or not user_id:
            raise IntegrationError("Missing connection_id or user_id for Google Sheets")
        
        # Get valid credentials
        credentials = await self.google_oauth_service.get_valid_credentials(connection_id, user_id)
        
        # Build Sheets API service
        service = build('sheets', 'v4', credentials=credentials)
        
        action = integration_key.split('.')[1]
        
        if action == 'lookup_row':
            spreadsheet_id = self._resolve_input_value(input_mappings.get('spreadsheet_id', {}), row_data)
            sheet_name = self._resolve_input_value(input_mappings.get('sheet_name', {}), row_data)
            search_column = self._resolve_input_value(input_mappings.get('search_column', {}), row_data)
            search_value = self._resolve_input_value(input_mappings.get('search_value', {}), row_data)
            
            # Get all data
            result = service.spreadsheets().values().get(
                spreadsheetId=spreadsheet_id,
                range=sheet_name
            ).execute()
            
            values = result.get('values', [])
            if not values:
                return {'found': False, 'rowData': None}
            
            headers = values[0]
            search_col_idx = next(
                (i for i, h in enumerate(headers) if h.lower() == search_column.lower()),
                -1
            )
            
            if search_col_idx == -1:
                raise IntegrationError(f"Column '{search_column}' not found")
            
            for i, row in enumerate(values[1:], start=2):
                if len(row) > search_col_idx and row[search_col_idx].lower() == search_value.lower():
                    row_data_result = {headers[j]: row[j] if j < len(row) else '' for j in range(len(headers))}
                    return {'found': True, 'rowIndex': i, 'rowData': row_data_result}
            
            return {'found': False, 'rowData': None}
            
        elif action == 'append_row':
            spreadsheet_id = self._resolve_input_value(input_mappings.get('spreadsheet_id', {}), row_data)
            sheet_name = self._resolve_input_value(input_mappings.get('sheet_name', {}), row_data)
            row_data_json = self._resolve_input_value(input_mappings.get('row_data', {}), row_data)
            
            import json
            row_obj = json.loads(row_data_json) if isinstance(row_data_json, str) else row_data_json
            
            # Get headers
            headers_result = service.spreadsheets().values().get(
                spreadsheetId=spreadsheet_id,
                range=f"{sheet_name}!1:1"
            ).execute()
            headers = headers_result.get('values', [[]])[0]
            
            # Build row based on headers
            new_row = [str(row_obj.get(h, '')) for h in headers]
            
            result = service.spreadsheets().values().append(
                spreadsheetId=spreadsheet_id,
                range=sheet_name,
                valueInputOption='USER_ENTERED',
                insertDataOption='INSERT_ROWS',
                body={'values': [new_row]}
            ).execute()
            
            return {'success': True, 'updatedRows': result.get('updates', {}).get('updatedRows', 0)}
            
        elif action == 'update_row':
            spreadsheet_id = self._resolve_input_value(input_mappings.get('spreadsheet_id', {}), row_data)
            sheet_name = self._resolve_input_value(input_mappings.get('sheet_name', {}), row_data)
            search_column = self._resolve_input_value(input_mappings.get('search_column', {}), row_data)
            search_value = self._resolve_input_value(input_mappings.get('search_value', {}), row_data)
            update_data_json = self._resolve_input_value(input_mappings.get('update_data', {}), row_data)
            
            import json
            update_obj = json.loads(update_data_json) if isinstance(update_data_json, str) else update_data_json
            
            # Lookup first
            lookup_result = await self._execute_google_sheets(
                'google_sheets.lookup_row',
                integration,
                {**input_mappings, '__connection_id__': connection_id, '__user_id__': user_id},
                row_data
            )
            
            if not lookup_result['found']:
                return {'updated': False, 'error': 'Row not found'}
            
            row_idx = lookup_result['rowIndex']
            existing = lookup_result['rowData']
            
            # Get headers
            headers_result = service.spreadsheets().values().get(
                spreadsheetId=spreadsheet_id,
                range=f"{sheet_name}!1:1"
            ).execute()
            headers = headers_result.get('values', [[]])[0]
            
            # Merge update
            updated_row = [str(update_obj.get(h, existing.get(h, ''))) for h in headers]
            
            service.spreadsheets().values().update(
                spreadsheetId=spreadsheet_id,
                range=f"{sheet_name}!A{row_idx}",
                valueInputOption='USER_ENTERED',
                body={'values': [updated_row]}
            ).execute()
            
            return {'updated': True, 'rowIndex': row_idx}
        
        raise IntegrationError(f"Unknown Google Sheets action: {action}")

    async def _execute_gmail(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        input_mappings: Dict[str, Dict[str, Any]],
        row_data: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Execute Gmail send email."""
        from googleapiclient.discovery import build
        import base64
        from email.mime.multipart import MIMEMultipart
        from email.mime.text import MIMEText
        
        logger.info(f"Executing Gmail integration: {integration_key}")
        
        connection_id = input_mappings.get('__connection_id__')
        user_id = input_mappings.get('__user_id__')
        
        if not connection_id or not user_id:
            raise IntegrationError("Missing connection_id or user_id for Gmail")
        
        credentials = await self.google_oauth_service.get_valid_credentials(connection_id, user_id)
        service = build('gmail', 'v1', credentials=credentials)
        
        to = self._resolve_input_value(input_mappings.get('to', {}), row_data)
        subject = self._resolve_input_value(input_mappings.get('subject', {}), row_data)
        body = self._resolve_input_value(input_mappings.get('body', {}), row_data)
        cc = self._resolve_input_value(input_mappings.get('cc', {}), row_data)
        
        # Get sender email
        profile = service.users().getProfile(userId='me').execute()
        from_email = profile.get('emailAddress', '')
        
        # Create message
        message = MIMEMultipart('alternative')
        message['to'] = to
        message['from'] = from_email
        message['subject'] = subject
        if cc:
            message['cc'] = cc
        
        # Add plain text and HTML
        text_part = MIMEText(body.replace('<[^>]*>', ''), 'plain')
        html_part = MIMEText(body, 'html')
        message.attach(text_part)
        message.attach(html_part)
        
        # Encode
        raw = base64.urlsafe_b64encode(message.as_bytes()).decode('utf-8')
        
        result = service.users().messages().send(
            userId='me',
            body={'raw': raw}
        ).execute()
        
        return {
            'success': True,
            'messageId': result.get('id'),
            'threadId': result.get('threadId')
        }

    async def _execute_hubspot(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        input_mappings: Dict[str, Dict[str, Any]],
        row_data: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Execute HubSpot CRM integrations."""
        logger.info(f"Executing HubSpot integration: {integration_key}")
        
        connection_id = input_mappings.get('__connection_id__')
        user_id = input_mappings.get('__user_id__')
        
        if not connection_id or not user_id:
            raise IntegrationError("Missing connection_id or user_id for HubSpot")
        
        access_token = await self.hubspot_oauth_service.get_valid_access_token(connection_id, user_id)
        
        action = integration_key.split('.')[1]
        headers = {
            'Authorization': f'Bearer {access_token}',
            'Content-Type': 'application/json'
        }
        
        if action == 'lookup_contact':
            email = self._resolve_input_value(input_mappings.get('email', {}), row_data)
            
            response = await self.client.post(
                'https://api.hubapi.com/crm/v3/objects/contacts/search',
                headers=headers,
                json={
                    'filterGroups': [{
                        'filters': [{
                            'propertyName': 'email',
                            'operator': 'EQ',
                            'value': email
                        }]
                    }]
                }
            )
            
            if response.status_code != 200:
                raise IntegrationError(f"HubSpot lookup failed: {response.text}")
            
            data = response.json()
            results = data.get('results', [])
            
            if not results:
                return {'found': False, 'contact': None}
            
            contact = results[0]
            return {
                'found': True,
                'id': contact.get('id'),
                **contact.get('properties', {})
            }
            
        elif action == 'create_contact':
            email = self._resolve_input_value(input_mappings.get('email', {}), row_data)
            firstname = self._resolve_input_value(input_mappings.get('firstname', {}), row_data)
            lastname = self._resolve_input_value(input_mappings.get('lastname', {}), row_data)
            company = self._resolve_input_value(input_mappings.get('company', {}), row_data)
            phone = self._resolve_input_value(input_mappings.get('phone', {}), row_data)
            jobtitle = self._resolve_input_value(input_mappings.get('jobtitle', {}), row_data)
            
            properties = {'email': email}
            if firstname:
                properties['firstname'] = firstname
            if lastname:
                properties['lastname'] = lastname
            if company:
                properties['company'] = company
            if phone:
                properties['phone'] = phone
            if jobtitle:
                properties['jobtitle'] = jobtitle
            
            response = await self.client.post(
                'https://api.hubapi.com/crm/v3/objects/contacts',
                headers=headers,
                json={'properties': properties}
            )
            
            if response.status_code == 409:
                # Contact exists, search and return
                return await self._execute_hubspot(
                    'hubspot.lookup_contact',
                    integration,
                    {**input_mappings, 'email': {'staticValue': email}},
                    row_data
                )
            
            if response.status_code not in (200, 201):
                raise IntegrationError(f"HubSpot create failed: {response.text}")
            
            data = response.json()
            return {
                'created': True,
                'id': data.get('id'),
                **data.get('properties', {})
            }
            
        elif action == 'update_contact':
            email = self._resolve_input_value(input_mappings.get('email', {}), row_data)
            properties_json = self._resolve_input_value(input_mappings.get('properties', {}), row_data)
            
            import json
            properties = json.loads(properties_json) if isinstance(properties_json, str) else properties_json
            
            # Lookup contact first
            lookup = await self._execute_hubspot(
                'hubspot.lookup_contact',
                integration,
                {**input_mappings, 'email': {'staticValue': email}},
                row_data
            )
            
            if not lookup.get('found'):
                return {'updated': False, 'error': 'Contact not found'}
            
            contact_id = lookup.get('id')
            
            response = await self.client.patch(
                f'https://api.hubapi.com/crm/v3/objects/contacts/{contact_id}',
                headers=headers,
                json={'properties': properties}
            )
            
            if response.status_code != 200:
                raise IntegrationError(f"HubSpot update failed: {response.text}")
            
            return {'updated': True, 'id': contact_id}
            
        elif action == 'lookup_company':
            domain = self._resolve_input_value(input_mappings.get('domain', {}), row_data)
            
            response = await self.client.post(
                'https://api.hubapi.com/crm/v3/objects/companies/search',
                headers=headers,
                json={
                    'filterGroups': [{
                        'filters': [{
                            'propertyName': 'domain',
                            'operator': 'EQ',
                            'value': domain
                        }]
                    }]
                }
            )
            
            if response.status_code != 200:
                raise IntegrationError(f"HubSpot company lookup failed: {response.text}")
            
            data = response.json()
            results = data.get('results', [])
            
            if not results:
                return {'found': False, 'company': None}
            
            company = results[0]
            return {
                'found': True,
                'id': company.get('id'),
                **company.get('properties', {})
            }
        
        raise IntegrationError(f"Unknown HubSpot action: {action}")

    async def _execute_slack(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        input_mappings: Dict[str, Dict[str, Any]],
        row_data: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Execute Slack integrations."""
        logger.info(f"Executing Slack integration: {integration_key}")
        
        connection_id = input_mappings.get('__connection_id__')
        user_id = input_mappings.get('__user_id__')
        
        if not connection_id or not user_id:
            raise IntegrationError("Missing connection_id or user_id for Slack")
        
        access_token = await self.slack_oauth_service.get_access_token(connection_id, user_id)
        
        action = integration_key.split('.')[1]
        headers = {
            'Authorization': f'Bearer {access_token}',
            'Content-Type': 'application/json'
        }
        
        if action == 'send_message':
            channel = self._resolve_input_value(input_mappings.get('channel', {}), row_data)
            text = self._resolve_input_value(input_mappings.get('text', {}), row_data)
            
            response = await self.client.post(
                'https://slack.com/api/chat.postMessage',
                headers=headers,
                json={'channel': channel, 'text': text}
            )
            
            data = response.json()
            if not data.get('ok'):
                raise IntegrationError(f"Slack send failed: {data.get('error')}")
            
            return {
                'success': True,
                'ts': data.get('ts'),
                'channel': data.get('channel')
            }
            
        elif action == 'send_dm':
            user_email = self._resolve_input_value(input_mappings.get('user_email', {}), row_data)
            text = self._resolve_input_value(input_mappings.get('text', {}), row_data)
            
            # Lookup user by email
            lookup_response = await self.client.get(
                f'https://slack.com/api/users.lookupByEmail?email={user_email}',
                headers=headers
            )
            
            lookup_data = lookup_response.json()
            if not lookup_data.get('ok'):
                raise IntegrationError(f"Slack user lookup failed: {lookup_data.get('error')}")
            
            slack_user_id = lookup_data.get('user', {}).get('id')
            
            # Open DM channel
            dm_response = await self.client.post(
                'https://slack.com/api/conversations.open',
                headers=headers,
                json={'users': slack_user_id}
            )
            
            dm_data = dm_response.json()
            if not dm_data.get('ok'):
                raise IntegrationError(f"Slack DM open failed: {dm_data.get('error')}")
            
            dm_channel = dm_data.get('channel', {}).get('id')
            
            # Send message
            response = await self.client.post(
                'https://slack.com/api/chat.postMessage',
                headers=headers,
                json={'channel': dm_channel, 'text': text}
            )
            
            data = response.json()
            if not data.get('ok'):
                raise IntegrationError(f"Slack DM send failed: {data.get('error')}")
            
            return {
                'success': True,
                'ts': data.get('ts'),
                'channel': dm_channel
            }
        
        raise IntegrationError(f"Unknown Slack action: {action}")
