"""
Google Slides Service for creating presentations from templates
Handles copying presentations, replacing placeholders, and organizing files
"""

import logging
import re
from typing import Dict, Any, Optional, List
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

from .google_oauth_service import GoogleOAuthService

logger = logging.getLogger(__name__)


class GoogleSlidesService:
    """
    Service for creating personalized Google Slides presentations
    """
    
    def __init__(self):
        self.oauth_service = GoogleOAuthService()
    
    async def create_presentation(
        self,
        connection_id: str,
        user_id: str,
        template_id: str,
        title: str,
        folder_id: Optional[str],
        placeholder_values: Dict[str, str]
    ) -> Dict[str, Any]:
        """
        Create a personalized presentation from a template
        
        Args:
            connection_id: Google OAuth connection ID
            user_id: User ID
            template_id: Source presentation ID to copy
            title: Title for the new presentation
            folder_id: Optional folder ID to move presentation to
            placeholder_values: Dict mapping placeholder names to replacement values
            
        Returns:
            Dict with presentation_id, presentation_url, and title
        """
        logger.info(f"Creating presentation from template {template_id} with title '{title}'")
        logger.info(f"Placeholder values: {list(placeholder_values.keys())}")
        
        # Get valid OAuth credentials
        credentials = await self.oauth_service.get_valid_credentials(connection_id, user_id)
        
        # Build Google Drive and Slides API clients
        drive_service = build('drive', 'v3', credentials=credentials)
        slides_service = build('slides', 'v1', credentials=credentials)
        
        try:
            # Step 1: Copy the template presentation
            logger.info(f"Copying template presentation {template_id}...")
            copied_file = drive_service.files().copy(
                fileId=template_id,
                body={'name': title}
            ).execute()
            
            new_presentation_id = copied_file['id']
            logger.info(f"Created new presentation: {new_presentation_id}")
            
            # Step 2: Replace placeholders in the presentation
            if placeholder_values:
                logger.info(f"Replacing {len(placeholder_values)} placeholders...")
                await self._replace_placeholders(
                    slides_service,
                    new_presentation_id,
                    placeholder_values
                )
            else:
                logger.info("No placeholders to replace")
            
            # Step 3: Move to folder if specified
            if folder_id and folder_id != 'root':
                logger.info(f"Moving presentation to folder {folder_id}...")
                # Get current parents
                file_metadata = drive_service.files().get(
                    fileId=new_presentation_id,
                    fields='parents'
                ).execute()
                
                previous_parents = ','.join(file_metadata.get('parents', []))
                
                # Move to new folder
                drive_service.files().update(
                    fileId=new_presentation_id,
                    addParents=folder_id,
                    removeParents=previous_parents,
                    fields='id, parents'
                ).execute()
                logger.info(f"Moved presentation to folder {folder_id}")
            
            # Step 4: Return result
            presentation_url = f"https://docs.google.com/presentation/d/{new_presentation_id}"
            
            result = {
                'presentation_id': new_presentation_id,
                'presentation_url': presentation_url,
                'title': title,
                'placeholders_replaced': len(placeholder_values),
            }
            
            logger.info(f"✅ Successfully created presentation: {presentation_url}")
            return result
            
        except HttpError as e:
            error_msg = f"Google API error: {e.status_code} - {e.reason}"
            logger.error(error_msg)
            raise Exception(error_msg)
        except Exception as e:
            logger.error(f"Failed to create presentation: {e}")
            raise
    
    async def _replace_placeholders(
        self,
        slides_service,
        presentation_id: str,
        placeholder_values: Dict[str, str]
    ):
        """
        Replace all {{placeholder}} text in the presentation
        
        Args:
            slides_service: Google Slides API service
            presentation_id: Presentation ID
            placeholder_values: Dict mapping placeholder names to values
        """
        try:
            # Build batch update requests
            requests = []
            
            for placeholder_name, value in placeholder_values.items():
                # Match both {{placeholder}} and {{  placeholder  }} (with whitespace)
                # We need to replace the exact text that was in the template
                search_patterns = [
                    f"{{{{{placeholder_name}}}}}",  # {{placeholder}}
                    f"{{{{ {placeholder_name} }}}}",  # {{ placeholder }}
                    f"{{{{  {placeholder_name}  }}}}",  # {{  placeholder  }}
                ]
                
                for pattern in search_patterns:
                    requests.append({
                        'replaceAllText': {
                            'containsText': {
                                'text': pattern,
                                'matchCase': False
                            },
                            'replaceText': str(value) if value is not None else ''
                        }
                    })
            
            if requests:
                # Execute batch update
                logger.info(f"Executing {len(requests)} text replacement requests...")
                response = slides_service.presentations().batchUpdate(
                    presentationId=presentation_id,
                    body={'requests': requests}
                ).execute()
                
                # Count actual replacements
                total_replacements = sum(
                    reply.get('replaceAllText', {}).get('occurrencesChanged', 0)
                    for reply in response.get('replies', [])
                )
                
                logger.info(f"Replaced {total_replacements} placeholder occurrences")
            
        except HttpError as e:
            logger.error(f"Failed to replace placeholders: {e}")
            raise Exception(f"Failed to replace placeholders: {e.reason}")
        except Exception as e:
            logger.error(f"Error replacing placeholders: {e}")
            raise
    
    def _resolve_template_value(
        self,
        template: str,
        row_data: Dict[str, Any]
    ) -> str:
        """
        Resolve a template string with {{column}} references
        
        Args:
            template: Template string with {{column}} syntax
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
