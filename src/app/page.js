import Navbar from "@/components/Navbar";
import HomeContent from "@/components/HomeContent";
import Footer from "@/components/Footer";
import { getPricingConfig } from "@/lib/pricing-config";
import { getUrlLanguage } from "@/lib/request-language";
import { localizedPublicPath, publicPageAlternates } from "@/lib/language";
import ro from "@/locales/ro.json";
import ru from "@/locales/ru.json";

export async function generateMetadata() {
  const lang = await getUrlLanguage();
  const copy = lang === "ru" ? ru : ro;

  return {
    title: copy["landing.metaTitle"],
    description: copy["landing.metaDescription"],
    alternates: {
      canonical: localizedPublicPath("/", lang),
      languages: publicPageAlternates("/"),
    },
  };
}

export default function Home() {
  const prices = getPricingConfig();

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <Navbar />
      <main className="flex-1">
        <HomeContent prices={prices} />
      </main>
      <Footer />
    </div>
  );
}
