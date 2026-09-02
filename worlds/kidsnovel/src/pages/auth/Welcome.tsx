import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { useAuth } from '@/contexts/AuthContext';
import logoColor from '@/assets/logos/Logopackage/RGB/color/Kidsnovel_C_RGB.png';

const Welcome: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, signInWithGoogle } = useAuth();
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (user) {
      navigate('/app/home', { replace: true });
    }
  }, [user, navigate]);

  const handleGoogleSignIn = async () => {
    setIsLoading(true);
    const { error } = await signInWithGoogle();
    if (!error) {
      navigate('/app/home');
    }
    setIsLoading(false);
  };

  return (
    <div className="min-h-screen bg-vanilla-light flex flex-col">
      <div className="absolute top-4 right-4 z-10">
        <LanguageSwitcher />
      </div>
      <div className="flex-1 flex flex-col items-center justify-center px-6 gap-8">
        <div className="text-center space-y-4">
          <img src={logoColor} alt="KidsNovel" className="h-16 mx-auto" />
          <p className="text-lg text-muted-foreground max-w-xs mx-auto">
            {t('auth.welcome.tagline')}
          </p>
        </div>

        <div className="w-full max-w-sm space-y-3">
          <Button
            variant="hero"
            size="lg"
            className="w-full"
            onClick={() => navigate('/auth/signup')}
          >
            {t('auth.welcome.createAccount')}
          </Button>
          <Button
            variant="outline"
            size="lg"
            className="w-full"
            onClick={() => navigate('/auth/signin')}
          >
            {t('auth.welcome.signIn')}
          </Button>
          <div className="relative py-2">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-vanilla-light px-2 text-muted-foreground">or</span>
            </div>
          </div>
          <GoogleSignInButton onClick={handleGoogleSignIn} isLoading={isLoading} />
        </div>
      </div>
    </div>
  );
};

export default Welcome;
