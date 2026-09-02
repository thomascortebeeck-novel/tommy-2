import React from 'react';
import { Link } from 'react-router-dom';
import logoColor from '@/assets/logos/Logopackage/RGB/color/Kidsnovel_C_RGB.png';

const PrivacyPolicy: React.FC = () => {
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-50 w-full bg-background/95 backdrop-blur py-4 px-4">
        <div className="container mx-auto flex items-center">
          <Link to="/"><img src={logoColor} alt="KidsNovel" className="h-10" /></Link>
        </div>
      </header>
      <div className="container mx-auto max-w-3xl px-4 py-12 space-y-8">
        <h1 className="text-3xl font-bold">Privacy Policy</h1>
        <p className="text-sm text-muted-foreground">Last updated: April 13, 2026</p>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">1. Who We Are</h2>
          <p>KidsNovel is operated by <strong>Novel</strong>, a company registered in Belgium.</p>
          <p>Address: De Braekeleerstraat 1, 2018 Antwerpen, Belgium<br/>
          Company number: BE0747.967.394<br/>
          Contact: thomas.cortebeeck@kids-novel.com</p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">2. What Data We Collect</h2>
          <p>We collect the following personal data when you use KidsNovel:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li><strong>Account information:</strong> name, email address, gender (optional), and authentication data via Firebase Auth or Google OAuth.</li>
            <li><strong>Photos:</strong> reference photos you upload for character creation. These are stored securely in Google Cloud Storage.</li>
            <li><strong>Content:</strong> stories, characters, and illustrations you create using our platform.</li>
            <li><strong>Payment data:</strong> processed securely by Stripe. We do not store credit card details.</li>
            <li><strong>Usage data:</strong> anonymous analytics to improve our service.</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">3. How We Use Your Data</h2>
          <ul className="list-disc pl-6 space-y-2">
            <li>To provide and operate the KidsNovel service.</li>
            <li>To generate AI-powered characters and stories based on your inputs.</li>
            <li>To process payments via Stripe.</li>
            <li>To send important service updates and, if opted in, marketing communications.</li>
            <li>To improve our AI models and service quality (aggregated, anonymized data only).</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">4. AI-Generated Content</h2>
          <p>KidsNovel uses artificial intelligence (OpenRouter API with Claude and Gemini models) to generate characters and stories. By using our service, you acknowledge that:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li>AI-generated content is creative and unique each time. Exact outcomes cannot be guaranteed.</li>
            <li>Reference photos are sent to AI providers for character generation only and are not stored by them.</li>
            <li>Generated content is for personal, non-commercial use unless otherwise agreed.</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">5. Data Storage and Security</h2>
          <p>Your data is stored on Google Cloud Platform (europe-west1 region) and Firebase. We use industry-standard security measures including:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li>Encrypted connections (HTTPS/TLS)</li>
            <li>Firebase Authentication for secure access</li>
            <li>Cloud SQL with automated backups</li>
            <li>Rate limiting and access controls on all API endpoints</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">6. Your Rights (GDPR)</h2>
          <p>As an EU resident, you have the right to:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li>Access your personal data</li>
            <li>Correct inaccurate data</li>
            <li>Delete your account and data</li>
            <li>Export your data (data portability)</li>
            <li>Withdraw consent for marketing communications</li>
            <li>Lodge a complaint with the Belgian Data Protection Authority (GBA)</li>
          </ul>
          <p>To exercise these rights, contact us at thomas.cortebeeck@kids-novel.com.</p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">7. Cookies</h2>
          <p>We use essential cookies for authentication and session management. We use Google Analytics for anonymous usage statistics. No advertising cookies are used.</p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">8. Third-Party Services</h2>
          <ul className="list-disc pl-6 space-y-2">
            <li><strong>Firebase (Google):</strong> Authentication, hosting, realtime database</li>
            <li><strong>Google Cloud Platform:</strong> Infrastructure and storage</li>
            <li><strong>OpenRouter:</strong> AI model API provider (Claude by Anthropic, Gemini by Google)</li>
            <li><strong>Stripe:</strong> Payment processing</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">9. Children's Privacy</h2>
          <p>KidsNovel is designed for parents and guardians to create content for their children. We do not knowingly collect personal data directly from children under 16. Parents/guardians are responsible for the content they create and upload.</p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">10. Changes to This Policy</h2>
          <p>We may update this Privacy Policy from time to time. We will notify users of significant changes via email or in-app notification.</p>
        </section>
      </div>
    </div>
  );
};

export default PrivacyPolicy;
