import { Helmet } from "@dr.pogodin/react-helmet";
import { type ReactElement, useState } from "react";
import { ScrollRestoration, useLocation } from "react-router";

import HomepageSameAsJsonLd from "@/components/HomepageSameAsJsonLd";
import Website from "@/layouts/Website";
import AiAssistantPanel from "@/components/AiAssistantPanel";
import { Sparkles, X } from "lucide-react";

interface RootLayoutProps {
  children: ReactElement;
}

export default function RootLayout({ children }: RootLayoutProps) {

  const isAiDomain = typeof window !== "undefined" && window.location.hostname.endsWith("shoptrack360.ai");
  const faviconHref = isAiDomain ? "/favicon-ai.png" : "/airo-assets/images/logo/favicon";

  const hasToken = typeof window !== "undefined" && !!(sessionStorage.getItem("lst_portal_token") || localStorage.getItem("lst_portal_token"));

  const [isAiOpen, setIsAiOpen] = useState(() => {
    if (typeof window !== "undefined") {
      return sessionStorage.getItem("lst_ai_chat_open") === "true";
    }
    return false;
  });

  const toggleAi = () => {
    setIsAiOpen((prev) => {
      const next = !prev;
      sessionStorage.setItem("lst_ai_chat_open", String(next));
      return next;
    });
  };

  return (
    <Website>
      <Helmet>
        <title>ShopTrack 360 — Secure Portal</title>
        <meta name="description" content="ShopTrack 360 corporate access portal. Authorized personnel only." />
        <link rel="preconnect" href="https://datastudio.google.com" />
        <link rel="preconnect" href="https://lookerstudio.google.com" />
        <link id="app-favicon" rel="icon" type="image/png" href={faviconHref} />
      </Helmet>
      <HomepageSameAsJsonLd />
      <ScrollRestoration />
      <div className="relative min-h-screen">
        {children}

        {hasToken && (
          <>
            {/* Global Floating AI Toggle Button (Desktop & Mobile) */}
            <button
              onClick={toggleAi}
              className={`fixed z-50 flex items-center justify-center p-3.5 bg-sky-500 text-white rounded-full shadow-2xl hover:bg-sky-600 active:scale-95 transition-all duration-200 ${
                isAiOpen ? "top-5 right-5" : "bottom-5 right-5"
              }`}
              title="Toggle AI Assistant"
            >
              {isAiOpen ? <X size={22} /> : <Sparkles size={22} />}
            </button>

            {/* Global Responsive AI Assistant Panel */}
            <div
              className={`fixed top-0 right-0 z-40 h-full w-full sm:w-[420px] bg-background border-l border-border shadow-2xl transition-transform duration-300 ease-in-out ${
                isAiOpen ? "translate-x-0" : "translate-x-full"
              }`}
            >
              {isAiOpen && (
                <div className="h-full flex flex-col relative pt-14 sm:pt-0">
                  {/* Mobile-only Close button at the top-right */}
                  <div className="sm:hidden absolute top-2 right-2 z-50">
                    <button
                      onClick={toggleAi}
                      className="p-2 text-muted-foreground hover:text-foreground rounded-lg bg-secondary"
                    >
                      <X size={20} />
                    </button>
                  </div>
                  <AiAssistantPanel open={isAiOpen} onClose={toggleAi} />
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Website>
  );
}