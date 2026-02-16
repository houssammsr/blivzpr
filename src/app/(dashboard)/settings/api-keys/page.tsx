import { getUserConfiguredServices } from '@/app/data/api-keys/api-keys';
import { AVAILABLE_SERVICES } from '@/lib/api-services/api-services';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import ApiKeyForm from '../../../../components/api-services/api-key-form';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

export const metadata = {
  title: 'API Key Settings | Apscrape',
  description: 'Configure your external API keys for Apscrape',
};

export default async function ApiKeysSettingsPage() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session) {
    redirect('/login');
  }

  // Get the services that the user has already configured
  const configuredServices = await getUserConfiguredServices();

  return (
    <div className="space-y-8 py-8 pt-0">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">API Settings</h1>
        <p className="text-muted-foreground">
          Configure your external API keys for data enrichment.
        </p>
      </div>

      <div className="grid max-w-5xl grid-cols-1 gap-6 md:grid-cols-2">
        {AVAILABLE_SERVICES.map(service => {
          const isConfigured = configuredServices.includes(service.name);

          return (
            <Card key={service.name} className="overflow-hidden">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div>
                    <CardTitle className="text-xl">{service.label} API Key</CardTitle>
                    <CardDescription className="mt-1.5">{service.description}</CardDescription>
                  </div>
                  {isConfigured && (
                    <Badge
                      variant="outline"
                      className="border-green-600/20 bg-green-50 text-green-700 dark:border-green-500/30 dark:bg-green-900/20 dark:text-green-400"
                    >
                      Configured
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <ApiKeyForm
                  serviceName={service.name}
                  serviceLabel={service.label}
                  placeholder={service.placeholder}
                  apiLink={service.link}
                  isConfigured={isConfigured}
                />
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
