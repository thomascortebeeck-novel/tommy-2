import React, { useState, Component, ErrorInfo, ReactNode } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Navigate, Link } from 'react-router-dom';
import { KpiDashboard } from '@/components/admin/KpiDashboard';
import { TicketManager } from '@/components/admin/TicketManager';
import { UsersCRM } from '@/components/admin/UsersCRM';
import { StoriesManager } from '@/components/admin/StoriesManager';
import { CharactersManager } from '@/components/admin/CharactersManager';
import { EmailManager } from '@/components/admin/EmailManager';
import { PushManager } from '@/components/admin/PushManager';
import { FeedbackManager } from '@/components/admin/FeedbackManager';
import { VoucherManager } from '@/components/admin/VoucherManager';
import { BlogManager } from '@/components/admin/BlogManager';
import { SocialManager } from '@/components/admin/SocialManager';
import { MonitoringTab } from '@/components/admin/MonitoringTab';
import { CostsManager } from '@/components/admin/CostsManager';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import logoColor from '@/assets/logos/Logopackage/RGB/color/Kidsnovel_C_RGB.png';

export const ADMIN_EMAILS = ['thomas.cortebeeck@kids-novel.com', 'thomas@novel-experience.com', 'thomas.cortebeeck@streamz.be'];

// Error boundary per tab — isolates crashes to individual tabs
class SafeTab extends Component<{ name: string; children: ReactNode }, { hasError: boolean; error: string }> {
  constructor(props: any) { super(props); this.state = { hasError: false, error: '' }; }
  static getDerivedStateFromError(error: Error) { return { hasError: true, error: String(error?.message || error || 'Unknown error') }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error(`[Admin:${this.props.name}] Error:`, error?.message); }
  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 text-center bg-red-50 rounded-lg mt-4">
          <h3 className="font-semibold mb-2">Error in {String(this.props.name)} tab</h3>
          <p className="text-sm text-muted-foreground mb-3">{String(this.state.error)}</p>
          <button onClick={() => this.setState({ hasError: false, error: '' })} className="text-primary underline text-sm">Try again</button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function AdminPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('kpis');

  if (!user || !ADMIN_EMAILS.includes(user.email || '')) {
    return <Navigate to="/app/home" replace />;
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-8">
          <h1 className="text-3xl">Admin Dashboard</h1>
          <Link to="/app/home">
            <img src={logoColor} alt="KidsNovel" className="h-10 cursor-pointer hover:opacity-80 transition-opacity" />
          </Link>
        </div>
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="flex-wrap">
            <TabsTrigger value="kpis">KPIs</TabsTrigger>
            <TabsTrigger value="users">Users</TabsTrigger>
            <TabsTrigger value="stories">Stories</TabsTrigger>
            <TabsTrigger value="characters">Characters</TabsTrigger>
            <TabsTrigger value="tickets">Tickets</TabsTrigger>
            <TabsTrigger value="feedback">Feedback</TabsTrigger>
            <TabsTrigger value="email">Email</TabsTrigger>
            <TabsTrigger value="vouchers">Vouchers</TabsTrigger>
            <TabsTrigger value="push">Push</TabsTrigger>
            <TabsTrigger value="social">Social</TabsTrigger>
            <TabsTrigger value="blog">Blog</TabsTrigger>
            <TabsTrigger value="costs">Costs</TabsTrigger>
            <TabsTrigger value="system">Monitoring</TabsTrigger>
          </TabsList>
          <TabsContent value="kpis"><SafeTab name="KPIs"><KpiDashboard /></SafeTab></TabsContent>
          <TabsContent value="users"><SafeTab name="Users"><UsersCRM /></SafeTab></TabsContent>
          <TabsContent value="stories"><SafeTab name="Stories"><StoriesManager /></SafeTab></TabsContent>
          <TabsContent value="characters"><SafeTab name="Characters"><CharactersManager /></SafeTab></TabsContent>
          <TabsContent value="tickets"><SafeTab name="Tickets"><TicketManager /></SafeTab></TabsContent>
          <TabsContent value="feedback"><SafeTab name="Feedback"><FeedbackManager /></SafeTab></TabsContent>
          <TabsContent value="email"><SafeTab name="Email"><EmailManager /></SafeTab></TabsContent>
          <TabsContent value="vouchers"><SafeTab name="Vouchers"><VoucherManager /></SafeTab></TabsContent>
          <TabsContent value="push"><SafeTab name="Push"><PushManager /></SafeTab></TabsContent>
          <TabsContent value="social"><SafeTab name="Social"><SocialManager /></SafeTab></TabsContent>
          <TabsContent value="blog"><SafeTab name="Blog"><BlogManager /></SafeTab></TabsContent>
          <TabsContent value="costs"><SafeTab name="Costs"><CostsManager /></SafeTab></TabsContent>
          <TabsContent value="system"><SafeTab name="Monitoring"><MonitoringTab /></SafeTab></TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
