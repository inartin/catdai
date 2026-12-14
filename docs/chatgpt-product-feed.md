# ChatGPT Business Hub product feeds

CatDai serves three public UTF-8 CSV snapshots when MAIB is the active payment provider. Business Hub documents CSV uploads and accepts a hosted URL that serves the file directly. The stable developer schema also shows JSONL. [Business Hub upload instructions](https://help.openai.com/en/articles/20001635-setting-up-your-business-on-chatgpt) · [Stable schema](https://developers.openai.com/commerce/specs/file-upload/products)

| Language | Path | Offers in order |
| --- | --- | --- |
| Romanian | `/feeds/chatgpt-ro.csv` | Cadastral report, sale or purchase estimate, valuation PDF |
| Russian | `/feeds/chatgpt-ru.csv` | Cadastral report, sale or purchase estimate, valuation PDF |
| English | `/feeds/chatgpt-en.csv` | Cadastral report |

Romanian and Russian have the same offers and ordering. The English feed lists Cadastru, which has a localized public purchase entry point. Sale estimates and valuation PDFs start in the Romanian and Russian estimator. They share that page URL and have distinct item and offer IDs. Feed copy is tailored for each language and reuses the existing translated report notes. Prices and IDs come from `src/lib/maib/products.mjs`. Product and image links use the canonical site origin.

Free tools (rent estimates, rent-yield and buy-versus-rent calculators, and 999.md listing analysis) stay on the public site. Discovery rows require a positive price. Generic prepaid credit packs are excluded because OpenAI restricts account-linked digital entitlements. [Stable schema](https://developers.openai.com/commerce/specs/file-upload/products) · [Commerce policies](https://openai.com/policies/commerce-policies/)

## Business Hub compatibility

- The feeds use Moldova (`MD`) and MAIB's actual `MDL` currency. Standard uploads target the US, and OpenAI's documented shared country set is US, CA and MX. Use these feeds for onboarding only after OpenAI confirms Moldova and MDL for the CatDai integration. [Stable schema](https://developers.openai.com/commerce/specs/file-upload/products)
- `is_digital=true` describes electronic delivery. The field requires feed-specific setup. CatDai's generated reports and estimates still need eligibility confirmation, and ChatGPT checkout is disabled by default. [Stable schema](https://developers.openai.com/commerce/specs/file-upload/products) · [Commerce policies](https://openai.com/policies/commerce-policies/)
- The schema documents one UTF-8 title and description per row. Each CatDai language has its own URL and `Content-Language` header. Ingestion and localized discovery for `ro`, `ru` and `en` in Moldova remain unverified. [Stable schema](https://developers.openai.com/commerce/specs/file-upload/products)
