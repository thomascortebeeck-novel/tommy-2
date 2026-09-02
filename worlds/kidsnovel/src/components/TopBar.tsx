import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { TokenBadge } from '@/components/TokenBadge';
import { useAuth } from '@/contexts/AuthContext';
import { User, LogOut, LifeBuoy, Shield, Gift } from 'lucide-react';
import { ADMIN_EMAILS } from '@/pages/admin/AdminPage';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import logoColor from '@/assets/logos/Logopackage/RGB/color/Kidsnovel_C_RGB.png';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { useNavigate } from 'react-router-dom';


interface TopBarProps {
  onCreateClick?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ onCreateClick }) => {
  const { t } = useTranslation();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  if (!user) return null;

  return (
    <header className="sticky top-0 z-50 w-full bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto px-4 py-4 flex items-center justify-between">
        <div className="flex items-center gap-6">
          <img
            src={logoColor}
            alt="KidsNovel"
            className="h-10 cursor-pointer hover:opacity-80 transition-opacity"
            onClick={() => navigate('/app/home')}
          />
        </div>

        <div className="flex items-center gap-4">
          <TokenBadge />

          <Button variant="hero" size="sm" onClick={() => {
            if (Capacitor.isNativePlatform()) {
              Browser.open({ url: 'https://kidsnovel.com/app/home?action=buy-tokens' });
            } else {
              onCreateClick?.();
            }
          }} className="hidden sm:flex">
            {t('common.buyTokens')}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="relative h-10 w-10 rounded-full">
                <Avatar className="h-10 w-10">
                  <AvatarFallback>
                    {user.email?.charAt(0).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-56" align="end" forceMount>
              <DropdownMenuItem onClick={() => navigate('/app/profile')}>
                <User className="mr-2 h-4 w-4" />
                <span>{t('common.profile')}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate('/app/support')}>
                <LifeBuoy className="mr-2 h-4 w-4" />
                <span>{t('common.support')}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate('/app/referral')}>
                <Gift className="mr-2 h-4 w-4" />
                <span>{t('common.referral')}</span>
              </DropdownMenuItem>
              {user.email && ADMIN_EMAILS.includes(user.email) && (
                <DropdownMenuItem onClick={() => navigate('/admin/dashboard')}>
                  <Shield className="mr-2 h-4 w-4" />
                  <span>Admin Panel</span>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={async () => { await signOut(); navigate(Capacitor.isNativePlatform() ? '/auth/welcome' : '/'); }}>
                <LogOut className="mr-2 h-4 w-4" />
                <span>{t('common.logOut')}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
};
