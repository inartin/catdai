import { buildChatGPTProductFeed } from "@/lib/chatgpt-product-feed";
import { getPaymentProvider } from "@/lib/payment-provider";

export async function GET(_request, { params }) {
  const { filename } = await params;
  const match = /^chatgpt-(ro|ru|en)\.csv$/.exec(filename);
  if (!match || getPaymentProvider() !== "maib") {
    return new Response("Not found", { status: 404 });
  }

  const [, language] = match;
  return new Response(buildChatGPTProductFeed(language), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Language": language,
      "Cache-Control": "public, max-age=300, s-maxage=300",
    },
  });
}
