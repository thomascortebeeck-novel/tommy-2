import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CheckCircle, Loader2, AlertCircle } from 'lucide-react';
import { api } from '@/integrations/api/client';

export default function Unsubscribe() {
  const [params] = useSearchParams();
  const email = params.get('email') || '';
  // Forward the HMAC sig and campaign id from the URL so the backend can
  // verify the request came from a legitimate KidsNovel email.
  const sig = params.get('sig') || '';
  const campaign = params.get('c') || '';
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!email) return;
    setStatus('loading');
    api.post<{ success: boolean }>('/api/profile/unsubscribe', { email, sig, c: campaign })
      .then(() => setStatus('success'))
      .catch((err: any) => {
        setErrorMsg(err?.message || 'Something went wrong');
        setStatus('error');
      });
  }, [email, sig, campaign]);

  return (
    <div className="min-h-screen bg-vanilla-light flex items-center justify-center p-4">
      <Card className="max-w-md w-full bg-white">
        <CardContent className="p-8 text-center">
          <img src="/kidsnovel-logo.png" alt="KidsNovel" className="h-12 mx-auto mb-6" />

          {!email && (
            <>
              <AlertCircle className="h-12 w-12 text-amber-500 mx-auto mb-4" />
              <h1 className="text-xl font-semibold mb-2">No email address provided</h1>
              <p className="text-muted-foreground text-sm mb-6">
                Please use the unsubscribe link from one of our emails.
              </p>
            </>
          )}

          {email && status === 'loading' && (
            <>
              <Loader2 className="h-10 w-10 text-primary animate-spin mx-auto mb-4" />
              <p className="text-muted-foreground">Unsubscribing {email}...</p>
            </>
          )}

          {email && status === 'success' && (
            <>
              <CheckCircle className="h-12 w-12 text-green-500 mx-auto mb-4" />
              <h1 className="text-xl font-semibold mb-2">You've been unsubscribed</h1>
              <p className="text-muted-foreground text-sm mb-2">
                {email} will no longer receive marketing emails from KidsNovel.
              </p>
              <p className="text-xs text-muted-foreground mb-6">
                You may still receive important account notifications (e.g., purchase confirmations and story completions).
              </p>
              <Button variant="outline" asChild>
                <a href="/">Back to KidsNovel</a>
              </Button>
            </>
          )}

          {email && status === 'error' && (
            <>
              <AlertCircle className="h-12 w-12 text-destructive mx-auto mb-4" />
              <h1 className="text-xl font-semibold mb-2">Unsubscribe failed</h1>
              <p className="text-muted-foreground text-sm mb-6">{errorMsg}</p>
              <Button variant="outline" asChild>
                <a href="mailto:hello@kidsnovel.com">Contact support</a>
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
