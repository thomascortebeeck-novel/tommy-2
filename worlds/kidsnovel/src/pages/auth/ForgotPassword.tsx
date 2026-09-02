import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AuthPageLayout } from '@/components/auth/AuthPageLayout';
import { useAuth } from '@/contexts/AuthContext';
import { Loader2 } from 'lucide-react';

const ForgotPassword: React.FC = () => {
  const { t } = useTranslation();
  const { resetPassword } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    const { error } = await resetPassword(email);
    if (!error) {
      setSent(true);
    }
    setIsLoading(false);
  };

  if (sent) {
    return (
      <AuthPageLayout title={t('auth.passwordResetSent')}>
        <div className="text-center space-y-4">
          <p className="text-muted-foreground">{t('auth.passwordResetSentDesc')}</p>
          <Link to="/auth/signin">
            <Button variant="outline" className="w-full">{t('auth.backToSignIn')}</Button>
          </Link>
        </div>
      </AuthPageLayout>
    );
  }

  return (
    <AuthPageLayout title={t('auth.resetPassword')} subtitle={t('auth.passwordResetSentDesc')}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="forgot-email">{t('auth.email')}</Label>
          <Input
            id="forgot-email"
            type="email"
            placeholder={t('auth.email')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <Button type="submit" className="w-full" disabled={isLoading}>
          {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {t('auth.sendResetLink')}
        </Button>
        <Link to="/auth/signin" className="block">
          <Button type="button" variant="ghost" className="w-full">
            {t('auth.backToSignIn')}
          </Button>
        </Link>
      </form>
    </AuthPageLayout>
  );
};

export default ForgotPassword;
