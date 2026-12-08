import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PuzzleGame } from "@/components/puzzle/PuzzleGame";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { getHeaderViewer } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "puzzle" });
  return { title: t("title"), description: t("description") };
}

/** The planetary puzzle: one picture of the world, cut into pieces and shuffled, that everybody puts back together. The whole page is the board. */
export default async function PuzzlePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const viewer = await getHeaderViewer();
  return (
    <div className="flex h-dvh flex-col">
      <SiteHeader viewer={viewer} />
      <main id="main" className="relative min-h-0 flex-1"><PuzzleGame /></main>
    </div>
  );
}
