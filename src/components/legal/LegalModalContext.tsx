"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { ShieldCheck, FileText } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTranslation } from "@/lib/i18n/context";
import {
  getLegalDocumentBundle,
  type LegalDocTab,
  type LegalSection,
} from "./legal-content";

interface LegalModalContextValue {
  openLegalModal: (tab?: LegalDocTab) => void;
  closeLegalModal: () => void;
}

const LegalModalContext = createContext<LegalModalContextValue>({
  openLegalModal: () => {},
  closeLegalModal: () => {},
});

export function useLegalModal(): LegalModalContextValue {
  return useContext(LegalModalContext);
}

export function LegalSectionsList({ sections }: { sections: LegalSection[] }) {
  return (
    <div className="space-y-4">
      {sections.map((section) => (
        <section
          key={section.title}
          className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] p-4 space-y-2"
        >
          <h3 className="text-xs sm:text-sm font-semibold text-[#1d1d1f] dark:text-white">
            {section.title}
          </h3>
          <ul className="space-y-1.5 text-xs leading-relaxed text-[#424245] dark:text-[#b4b4bb]">
            {section.items.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#0071e3] dark:bg-[#00f3ff] shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function LegalHyperlink({
  tab,
  children,
  className = "font-medium text-[#0066cc] dark:text-[#2997ff] underline underline-offset-2 hover:opacity-80 cursor-pointer transition-opacity",
}: {
  tab: LegalDocTab;
  children: React.ReactNode;
  className?: string;
}) {
  const { openLegalModal } = useLegalModal();
  const href = tab === "terms" ? "/termos" : "/privacidade";

  return (
    <a
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        openLegalModal(tab);
      }}
      className={className}
    >
      {children}
    </a>
  );
}

export function LegalModalProvider({ children }: { children: React.ReactNode }) {
  const { locale } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<LegalDocTab>("terms");
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const openLegalModal = useCallback((tab: LegalDocTab = "terms") => {
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      lastTriggerRef.current = document.activeElement;
    }
    setActiveTab(tab);
    setIsOpen(true);
  }, []);

  const closeLegalModal = useCallback(() => {
    setIsOpen(false);
  }, []);

  useEffect(() => {
    if (isOpen && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [activeTab, isOpen]);

  const bundle = getLegalDocumentBundle(locale === "es" ? "en" : locale);

  return (
    <LegalModalContext.Provider value={{ openLegalModal, closeLegalModal }}>
      {children}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            lastTriggerRef.current?.focus();
          }}
          className="w-[calc(100%-1.5rem)] max-w-3xl max-h-[88vh] flex flex-col overflow-hidden bg-white dark:bg-[#121214]/95 border border-black/[0.08] dark:border-white/[0.12] backdrop-blur-2xl rounded-[26px] p-5 sm:p-6 shadow-2xl text-[#1d1d1f] dark:text-[#f5f5f7]"
        >
          <DialogHeader className="text-left pr-8 shrink-0">
            <DialogTitle className="text-lg sm:text-xl font-bold tracking-tight text-[#1d1d1f] dark:text-white">
              {bundle.modalTitle}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#515154] dark:text-[#86868b]">
              {bundle.modalSubtitle} • {bundle.lastUpdatedLabel}: {bundle.lastUpdatedDate}
            </DialogDescription>
          </DialogHeader>

          <Tabs
            value={activeTab}
            onValueChange={(value) => setActiveTab(value === "privacy" ? "privacy" : "terms")}
            className="flex flex-col min-h-0 flex-1 overflow-hidden"
          >
            <TabsList className="grid w-full grid-cols-2 mb-3 shrink-0">
              <TabsTrigger value="terms" className="gap-1.5 min-w-0 overflow-hidden">
                <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{bundle.termsTabLabel}</span>
              </TabsTrigger>
              <TabsTrigger value="privacy" className="gap-1.5 min-w-0 overflow-hidden">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{bundle.privacyTabLabel}</span>
              </TabsTrigger>
            </TabsList>

            <div ref={scrollContainerRef} className="flex-1 min-h-0 overflow-y-auto p-1">
              <TabsContent value="terms" className="mt-0 pb-2">
                <LegalSectionsList sections={bundle.termsSections} />
              </TabsContent>
              <TabsContent value="privacy" className="mt-0 pb-2">
                <LegalSectionsList sections={bundle.privacySections} />
              </TabsContent>
            </div>
          </Tabs>

          <div className="shrink-0 pt-3 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#515154] dark:text-[#86868b]">
            <span>
              {bundle.contactLabel}:{" "}
              <a
                href={`mailto:${bundle.contactEmail}`}
                className="font-medium text-[#0066cc] dark:text-[#00f3ff] hover:underline"
              >
                {bundle.contactEmail}
              </a>
            </span>
            <a
              href={activeTab === "terms" ? "/termos" : "/privacidade"}
              onClick={closeLegalModal}
              className="underline hover:text-[#1d1d1f] dark:hover:text-white transition-colors"
            >
              {activeTab === "terms" ? "/termos" : "/privacidade"}
            </a>
          </div>
        </DialogContent>
      </Dialog>
    </LegalModalContext.Provider>
  );
}
