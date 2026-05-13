'use client';

import React, { useCallback, useState } from 'react';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { Button } from '@gitroom/react/form/button';
import { Input } from '@gitroom/react/form/input';

const PROVIDERS = [
  { identifier: 'linkedin', name: 'LinkedIn' },
  { identifier: 'linkedin-page', name: 'LinkedIn Page' },
  { identifier: 'x', name: 'X (Twitter)' },
  { identifier: 'facebook', name: 'Facebook' },
  { identifier: 'instagram', name: 'Instagram' },
  { identifier: 'instagram-standalone', name: 'Instagram Standalone' },
  { identifier: 'youtube', name: 'YouTube' },
  { identifier: 'tiktok', name: 'TikTok' },
  { identifier: 'pinterest', name: 'Pinterest' },
  { identifier: 'dribbble', name: 'Dribbble' },
  { identifier: 'discord', name: 'Discord' },
  { identifier: 'slack', name: 'Slack' },
  { identifier: 'reddit', name: 'Reddit' },
  { identifier: 'threads', name: 'Threads' },
  { identifier: 'github', name: 'GitHub' },
];

type SavedCredential = {
  providerIdentifier: string;
  clientId: string;
  clientSecret: string;
};

const useProviderCredentials = () => {
  const fetch = useFetch();
  return useSWR<SavedCredential[]>('provider-credentials', async () => {
    const res = await fetch('/integrations/provider-credentials');
    return res.json();
  });
};

const ProviderRow: React.FC<{
  identifier: string;
  name: string;
  saved?: SavedCredential;
  onSaved: () => void;
}> = ({ identifier, name, saved, onSaved }) => {
  const fetch = useFetch();
  const toast = useToaster();
  const [clientId, setClientId] = useState(saved?.clientId ?? '');
  const [clientSecret, setClientSecret] = useState(saved?.clientSecret ?? '');
  const [loading, setLoading] = useState(false);

  const save = useCallback(async () => {
    if (!clientId.trim() || !clientSecret.trim()) {
      toast.show('Both Client ID and Client Secret are required.', 'warning');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/integrations/provider-credentials/${identifier}`, {
        method: 'POST',
        body: JSON.stringify({ clientId: clientId.trim(), clientSecret: clientSecret.trim() }),
      });
      if (!res.ok) throw new Error();
      toast.show(`${name} credentials saved.`, 'success');
      onSaved();
    } catch {
      toast.show(`Failed to save ${name} credentials.`, 'warning');
    } finally {
      setLoading(false);
    }
  }, [clientId, clientSecret, fetch, identifier, name, onSaved, toast]);

  return (
    <div className="flex flex-col gap-[8px] p-[16px] bg-tableBg rounded-[8px]">
      <p className="text-[14px] font-semibold text-textColor">{name}</p>
      <div className="flex gap-[12px] items-end flex-wrap">
        <div className="flex-1 min-w-[200px]">
          <Input
            label="Client ID"
            name={`${identifier}_clientId`}
            value={clientId}
            onChange={(e) => setClientId((e.target as HTMLInputElement).value)}
            placeholder="Enter Client ID"
          />
        </div>
        <div className="flex-1 min-w-[200px]">
          <Input
            label="Client Secret"
            name={`${identifier}_clientSecret`}
            type="password"
            value={clientSecret}
            onChange={(e) => setClientSecret((e.target as HTMLInputElement).value)}
            placeholder="Enter Client Secret"
          />
        </div>
        <Button loading={loading} onClick={save}>
          Save
        </Button>
      </div>
    </div>
  );
};

export const ProviderCredentialsComponent: React.FC = () => {
  const { data, mutate } = useProviderCredentials();

  return (
    <div className="flex flex-col gap-[16px]">
      <div className="flex flex-col gap-[4px]">
        <h3 className="text-[20px] font-semibold">API Credentials</h3>
        <p className="text-[14px] text-inputText">
          Store your own OAuth app credentials per provider. When set, these override the server-level environment variables for your organization.
        </p>
      </div>
      <div className="flex flex-col gap-[12px]">
        {PROVIDERS.map((p) => (
          <ProviderRow
            key={p.identifier}
            identifier={p.identifier}
            name={p.name}
            saved={data?.find((s) => s.providerIdentifier === p.identifier)}
            onSaved={() => mutate()}
          />
        ))}
      </div>
    </div>
  );
};
