"""
SSRF Protection utilities for HTTP API enrichment
Blocks requests to private networks, localhost, and cloud metadata endpoints
"""

import ipaddress
import socket
import logging
import fnmatch
from typing import List
from urllib.parse import urlparse

from .errors import SSRFError

logger = logging.getLogger(__name__)

# Blocked IP ranges (private networks, loopback, link-local, metadata)
BLOCKED_IP_RANGES = [
    ipaddress.ip_network('10.0.0.0/8'),       # Private Class A
    ipaddress.ip_network('172.16.0.0/12'),    # Private Class B
    ipaddress.ip_network('192.168.0.0/16'),   # Private Class C
    ipaddress.ip_network('127.0.0.0/8'),      # Loopback
    ipaddress.ip_network('169.254.0.0/16'),   # Link-local (AWS metadata)
    ipaddress.ip_network('0.0.0.0/8'),        # Current network
    ipaddress.ip_network('100.64.0.0/10'),    # Carrier-grade NAT
    ipaddress.ip_network('192.0.0.0/24'),     # IETF Protocol Assignments
    ipaddress.ip_network('192.0.2.0/24'),     # TEST-NET-1
    ipaddress.ip_network('198.51.100.0/24'),  # TEST-NET-2
    ipaddress.ip_network('203.0.113.0/24'),   # TEST-NET-3
    ipaddress.ip_network('224.0.0.0/4'),      # Multicast
    ipaddress.ip_network('240.0.0.0/4'),      # Reserved
    ipaddress.ip_network('255.255.255.255/32'), # Broadcast
    # IPv6 blocked ranges
    ipaddress.ip_network('::1/128'),          # Loopback
    ipaddress.ip_network('fc00::/7'),         # Unique local
    ipaddress.ip_network('fe80::/10'),        # Link-local
    ipaddress.ip_network('ff00::/8'),         # Multicast
]

# Blocked hostnames
BLOCKED_HOSTNAMES = [
    'localhost',
    'localhost.localdomain',
    '*.local',
    '*.internal',
    '*.localhost',
    'metadata.google.internal',
    'metadata',
]

# Cloud metadata endpoints
BLOCKED_METADATA_HOSTS = [
    '169.254.169.254',  # AWS/GCP/Azure metadata
    'metadata.google.internal',
    'metadata.gke.internal',
]


def is_ip_blocked(ip_str: str) -> bool:
    """
    Check if an IP address is in a blocked range
    """
    try:
        ip = ipaddress.ip_address(ip_str)
        for network in BLOCKED_IP_RANGES:
            if ip in network:
                return True
        return False
    except ValueError:
        return False


def is_hostname_blocked(hostname: str) -> bool:
    """
    Check if a hostname matches blocked patterns
    """
    hostname_lower = hostname.lower()
    
    for pattern in BLOCKED_HOSTNAMES:
        if fnmatch.fnmatch(hostname_lower, pattern):
            return True
    
    if hostname_lower in BLOCKED_METADATA_HOSTS:
        return True
    
    return False


def resolve_hostname(hostname: str) -> List[str]:
    """
    Resolve hostname to IP addresses
    """
    try:
        results = socket.getaddrinfo(hostname, None, socket.AF_UNSPEC, socket.SOCK_STREAM)
        return list(set(result[4][0] for result in results))
    except socket.gaierror:
        return []


def validate_url(url: str) -> None:
    """
    Validate URL for SSRF attacks
    Raises SSRFError if URL is blocked
    """
    parsed = urlparse(url)
    
    # 1. Only allow http/https
    if parsed.scheme not in ('http', 'https'):
        raise SSRFError(f"Invalid URL scheme: {parsed.scheme}. Only http/https allowed.")
    
    # 2. Must have a host
    hostname = parsed.hostname
    if not hostname:
        raise SSRFError("URL must have a valid hostname")
    
    # 3. Check blocked hostnames
    if is_hostname_blocked(hostname):
        raise SSRFError(f"Hostname '{hostname}' is blocked")
    
    # 4. Try to parse as IP address directly
    try:
        ip = ipaddress.ip_address(hostname)
        if is_ip_blocked(str(ip)):
            raise SSRFError(f"IP address '{hostname}' is in a blocked range")
        return  # Valid IP, not blocked
    except ValueError:
        pass  # Not an IP, continue with DNS resolution
    
    # 5. Resolve hostname and check IPs
    resolved_ips = resolve_hostname(hostname)
    if not resolved_ips:
        # Allow request to proceed - DNS may resolve at request time
        logger.warning(f"Could not resolve hostname '{hostname}' for SSRF check")
        return
    
    for ip in resolved_ips:
        if is_ip_blocked(ip):
            raise SSRFError(f"Hostname '{hostname}' resolves to blocked IP '{ip}'")
    
    logger.debug(f"URL passed SSRF validation: {parsed.scheme}://{hostname}")


def is_host_allowed(host: str, allowed_hosts: List[str]) -> bool:
    """
    Check if a host matches any of the allowed host patterns
    Supports wildcards like *.example.com
    
    Args:
        host: The host to check (e.g., "api.stripe.com")
        allowed_hosts: List of allowed patterns (e.g., ["*.stripe.com", "api.example.com"])
        
    Returns:
        True if host matches any allowed pattern
    """
    if not allowed_hosts:
        return True  # No restrictions
    
    host_lower = host.lower()
    
    # Remove port if present
    if ':' in host_lower:
        host_lower = host_lower.split(':')[0]
    
    for pattern in allowed_hosts:
        pattern_lower = pattern.lower()
        
        # Exact match
        if host_lower == pattern_lower:
            return True
        
        # Wildcard match (*.example.com)
        if pattern_lower.startswith('*.'):
            suffix = pattern_lower[1:]  # .example.com
            if host_lower.endswith(suffix) or host_lower == pattern_lower[2:]:
                return True
        
        # fnmatch for more complex patterns
        if fnmatch.fnmatch(host_lower, pattern_lower):
            return True
    
    return False
