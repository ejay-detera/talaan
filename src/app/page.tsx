import { LandingMotionOrchestrator } from "@/components/landing/LandingMotionOrchestrator";
import { EditorialHeader } from "@/components/landing/EditorialHeader";
import { EditorialPosterHero } from "@/components/landing/EditorialPosterHero";
import { EditorialTicker } from "@/components/landing/EditorialTicker";
import { EditorialReceiptFlow } from "@/components/landing/EditorialReceiptFlow";
import { EditorialNotepadShowcase } from "@/components/landing/EditorialNotepadShowcase";
import { EditorialClosingCta } from "@/components/landing/EditorialClosingCta";

export default function HomePage() {
  return (
    <LandingMotionOrchestrator>
      <EditorialHeader />
      <main className="flex-1 w-full">
        <EditorialPosterHero />
        <EditorialTicker />
        <EditorialReceiptFlow />
        <EditorialNotepadShowcase />
        <EditorialClosingCta />
      </main>
    </LandingMotionOrchestrator>
  );
}
