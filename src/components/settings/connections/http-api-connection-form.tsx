'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import {
  createHttpApiConnection,
  updateHttpApiConnection,
  type HttpApiConnectionAuthType,
  type HttpApiConnectionPublic,
} from '@/lib/connections/http-api-connection-actions';

type Props = {
  mode: 'create' | 'edit';
  connection?: HttpApiConnectionPublic;
};

function parseAllowedHosts(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(Boolean);
}

export function HttpApiConnectionForm({ mode, connection }: Props) {
  const router = useRouter();

  const [name, setName] = useState(connection?.name ?? '');
  const [authType, setAuthType] = useState<HttpApiConnectionAuthType>(connection?.authType ?? 'bearer');
  const [authHeaderName, setAuthHeaderName] = useState(connection?.authHeaderName ?? 'X-API-Key');
  const [authQueryParamName, setAuthQueryParamName] = useState(connection?.authQueryParamName ?? 'api_key');
  const [allowedHostsText, setAllowedHostsText] = useState((connection?.allowedHosts ?? []).join('\n'));
  const [secret, setSecret] = useState('');

  const [rotateSecret, setRotateSecret] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const showHeaderName = authType === 'api_key_header';
  const showQueryName = authType === 'api_key_query';
  const needsSecret = authType !== 'none' && (mode === 'create' || rotateSecret);

  const allowedHostsPreview = useMemo(() => parseAllowedHosts(allowedHostsText), [allowedHostsText]);

  const onSubmit = async () => {
    if (!name.trim()) {
      toast.error('Connection name is required');
      return;
    }

    if (needsSecret && !secret.trim()) {
      toast.error('Secret is required');
      return;
    }

    setIsSaving(true);
    try {
      if (mode === 'create') {
        const result = await createHttpApiConnection({
          name: name.trim(),
          allowedHosts: allowedHostsPreview,
          authType,
          authHeaderName: showHeaderName ? authHeaderName : null,
          authQueryParamName: showQueryName ? authQueryParamName : null,
          secret: authType === 'none' ? null : secret,
        });

        if (!result.success) {
          toast.error(result.error);
          return;
        }

        toast.success('Connection created');
        router.push(`/settings/connections/${result.connection.id}`);
        router.refresh();
        return;
      }

      if (!connection?.id) {
        toast.error('Missing connection id');
        return;
      }

      const result = await updateHttpApiConnection({
        id: connection.id,
        name: name.trim(),
        allowedHosts: allowedHostsPreview,
        authType,
        authHeaderName: showHeaderName ? authHeaderName : null,
        authQueryParamName: showQueryName ? authQueryParamName : null,
        rotateSecret,
        secret: rotateSecret ? secret : null,
      });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      toast.success('Connection updated');
      setSecret('');
      setRotateSecret(false);
      router.refresh();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="name">Name</Label>
        <Input id="name" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Stripe Prod" />
      </div>

      <div className="space-y-2">
        <Label>Auth Type</Label>
        <Select value={authType} onValueChange={v => setAuthType(v as HttpApiConnectionAuthType)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="bearer">Bearer</SelectItem>
            <SelectItem value="api_key_header">API Key (Header)</SelectItem>
            <SelectItem value="api_key_query">API Key (Query)</SelectItem>
            <SelectItem value="basic">Basic</SelectItem>
            <SelectItem value="none">None</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {showHeaderName && (
        <div className="space-y-2">
          <Label htmlFor="headerName">Header Name</Label>
          <Input id="headerName" value={authHeaderName ?? ''} onChange={e => setAuthHeaderName(e.target.value)} />
        </div>
      )}

      {showQueryName && (
        <div className="space-y-2">
          <Label htmlFor="queryName">Query Param Name</Label>
          <Input id="queryName" value={authQueryParamName ?? ''} onChange={e => setAuthQueryParamName(e.target.value)} />
        </div>
      )}

      {mode === 'edit' && authType !== 'none' && (
        <div className="flex items-center gap-2">
          <Switch checked={rotateSecret} onCheckedChange={setRotateSecret} />
          <Label>Rotate secret</Label>
        </div>
      )}

      {authType !== 'none' && (mode === 'create' || rotateSecret) && (
        <div className="space-y-2">
          <Label htmlFor="secret">Secret</Label>
          <Input
            id="secret"
            type="password"
            value={secret}
            onChange={e => setSecret(e.target.value)}
            placeholder={authType === 'basic' ? 'username:password' : 'your-api-key'}
          />
          <div className="text-xs text-muted-foreground">
            This is encrypted server-side and never sent back to the browser.
          </div>
        </div>
      )}

      <div className="space-y-2">
        <Label>Allowed Hosts (Optional)</Label>
        <Textarea
          value={allowedHostsText}
          onChange={e => setAllowedHostsText(e.target.value)}
          rows={3}
          placeholder={'api.stripe.com\n*.hubapi.com'}
        />
        <div className="text-xs text-muted-foreground">
          Restrict this connection to specific hosts. Leave empty to allow any host.
          Supports wildcards like <span className="font-mono">*.example.com</span>.
        </div>
      </div>

      <div className="flex gap-2">
        <Button onClick={onSubmit} disabled={isSaving}>
          {isSaving ? 'Saving…' : mode === 'create' ? 'Create connection' : 'Save changes'}
        </Button>
        <Button variant="outline" onClick={() => router.push('/settings/connections')}>Cancel</Button>
      </div>
    </div>
  );
}
