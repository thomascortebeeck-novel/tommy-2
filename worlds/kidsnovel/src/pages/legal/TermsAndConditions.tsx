import React from 'react';
import { Link } from 'react-router-dom';
import logoColor from '@/assets/logos/Logopackage/RGB/color/Kidsnovel_C_RGB.png';

const TermsAndConditions: React.FC = () => {
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-50 w-full bg-background/95 backdrop-blur py-4 px-4">
        <div className="container mx-auto flex items-center">
          <Link to="/"><img src={logoColor} alt="KidsNovel" className="h-10" /></Link>
        </div>
      </header>
      <div className="container mx-auto max-w-3xl px-4 py-12 space-y-8">
        <h1 className="text-3xl font-bold">Terms and Conditions</h1>
        <p className="text-sm text-muted-foreground">Last updated: April 13, 2026</p>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">1. About KidsNovel</h2>
          <p>KidsNovel is an AI-powered platform that allows parents and guardians to create personalized children's storybooks. The service is operated by <strong>Novel</strong>, De Braekeleerstraat 1, 2018 Antwerpen, Belgium (BE0747.967.394).</p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">2. Account Registration</h2>
          <p>To use KidsNovel, you must create an account. You must be at least 16 years old or have parental consent. You are responsible for maintaining the security of your account credentials.</p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">3. Token System and Payments</h2>
          <ul className="list-disc pl-6 space-y-2">
            <li>KidsNovel uses a token-based system. Tokens are required to create characters and generate stories.</li>
            <li>Token costs: 1 token per character, 1 token per story preview, 1 token per story page.</li>
            <li>Token packages: 20 tokens (€4.99), 50 tokens (€9.99), 100 tokens (€17.49).</li>
            <li>Payments are processed securely via Stripe in EUR.</li>
            <li>Tokens are non-refundable once used. Unused tokens do not expire.</li>
            <li>New users receive 1 free token upon registration.</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">4. AI-Generated Content Disclaimer</h2>
          <p className="font-medium">By using KidsNovel, you acknowledge and agree that:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li><strong>No guarantee of outcomes:</strong> AI-generated characters and story illustrations are creative and unique each time. We cannot guarantee specific results, likeness accuracy, or artistic consistency.</li>
            <li><strong>Results may vary:</strong> The quality and appearance of generated content depends on factors including the reference photo quality, chosen art style, and story parameters.</li>
            <li><strong>Reject and regenerate:</strong> You may reject generated content during the approval step and regenerate. Tokens for rejected previews are not refunded, but you can try again.</li>
            <li><strong>Content suitability:</strong> While we design our AI prompts for child-appropriate content, AI outputs are not manually reviewed. Parents should review all generated content before sharing with children.</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">5. Uploaded Content</h2>
          <ul className="list-disc pl-6 space-y-2">
            <li>You retain ownership of photos you upload.</li>
            <li>By uploading photos, you grant KidsNovel a limited license to process them for character generation.</li>
            <li>You must have the right to upload any photos you submit (e.g., photos of your own children or family).</li>
            <li>Do not upload photos of people without their consent.</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">6. Intellectual Property</h2>
          <ul className="list-disc pl-6 space-y-2">
            <li>Generated stories and illustrations are created for your personal use.</li>
            <li>You may download, print, and share stories with family and friends.</li>
            <li>Commercial use of generated content requires explicit written permission.</li>
            <li>The KidsNovel brand, logo, and platform remain our intellectual property.</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">7. Acceptable Use</h2>
          <p>You agree not to:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li>Use the service for illegal or harmful purposes.</li>
            <li>Upload inappropriate, offensive, or harmful content.</li>
            <li>Attempt to circumvent the token system or exploit the service.</li>
            <li>Reverse engineer or scrape the platform or AI outputs.</li>
            <li>Create content that depicts violence, abuse, or inappropriate themes for children.</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">8. Service Availability</h2>
          <p>We strive to maintain high availability but do not guarantee uninterrupted service. AI generation times may vary. We reserve the right to modify, suspend, or discontinue features with reasonable notice.</p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">9. Limitation of Liability</h2>
          <p>To the maximum extent permitted by Belgian and EU law, Novel shall not be liable for indirect, incidental, or consequential damages arising from the use of KidsNovel. Our total liability is limited to the amount you have paid for tokens in the preceding 12 months.</p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">10. Governing Law</h2>
          <p>These terms are governed by Belgian law. Any disputes shall be resolved by the courts of Antwerpen, Belgium.</p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">11. Contact</h2>
          <p>For questions about these terms, contact us at thomas.cortebeeck@kids-novel.com.</p>
        </section>
      </div>
    </div>
  );
};

export default TermsAndConditions;
