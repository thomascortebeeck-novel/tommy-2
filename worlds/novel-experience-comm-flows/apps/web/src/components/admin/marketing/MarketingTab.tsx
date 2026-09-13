import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { OverviewPanel } from "./OverviewPanel";
import { EmailTemplatesPanel } from "./EmailTemplatesPanel";
import { AudiencesPanel } from "./AudiencesPanel";
import { AutomationsPanel } from "./AutomationsPanel";

/**
 * Admin Marketing tab (Task 10, NOVA-310). Secondary sub-tab nav styled like
 * the primary admin tab bar (AdminPage.tsx TABS nav — same classes, one level
 * down). All four panels (Overview, Emails, Audiences, Automations) are wired.
 */
type MarketingSubTab = "overview" | "emails" | "audiences" | "automations";

const SUB_TABS: MarketingSubTab[] = ["overview", "emails", "audiences", "automations"];

export function MarketingTab() {
  const { t } = useTranslation();
  const [subTab, setSubTab] = useState<MarketingSubTab>("overview");

  return (
    <div className="space-y-4">
      <nav
        role="tablist"
        aria-label={t("admin.marketing.subTabsLabel")}
        className="flex gap-1 border-b border-cream-deep"
      >
        {SUB_TABS.map((tab) => (
          <button
            key={tab}
            role="tab"
            aria-selected={subTab === tab}
            aria-controls={`marketing-panel-${tab}`}
            id={`marketing-tab-${tab}`}
            data-testid={`marketing-subtab-${tab}`}
            className={`px-4 py-2 text-sm font-semibold rounded-t-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle ${
              subTab === tab
                ? "bg-white border border-b-white border-cream-deep text-ink -mb-px"
                : "text-ink-soft hover:text-ink"
            }`}
            onClick={() => setSubTab(tab)}
          >
            {t(`admin.marketing.nav.${tab}`)}
          </button>
        ))}
      </nav>

      <div role="tabpanel" id={`marketing-panel-${subTab}`} aria-labelledby={`marketing-tab-${subTab}`}>
        {subTab === "overview" ? (
          <OverviewPanel />
        ) : subTab === "emails" ? (
          <EmailTemplatesPanel />
        ) : subTab === "audiences" ? (
          <AudiencesPanel />
        ) : (
          <AutomationsPanel onNavigateToOverview={() => setSubTab("overview")} />
        )}
      </div>
    </div>
  );
}
