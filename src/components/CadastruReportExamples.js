"use client";

import Link from "next/link";
import { cadastruExamples } from "@/lib/cadastru-example";
import { fetchWithStatisticsAuth } from "@/lib/statistics-client";

const reportTypes = ["apartment", "land"];
const copyByLanguage = {
  ro: {
    title: "Exemple de rapoarte cadastrale",
    description: "Explorează gratuit datele cadastrale ale unor imobile reale.",
    action: "Vezi exemplu",
    apartment: { title: "Apartament", description: "54 m² · Chișinău" },
    land: { title: "Teren cu casă", description: "Date despre teren și construcții" },
  },
  ru: {
    title: "Примеры кадастровых отчётов",
    description: "Посмотрите бесплатно кадастровые данные реальных объектов.",
    action: "Смотреть пример",
    apartment: { title: "Квартира", description: "54 м² · Кишинёв" },
    land: { title: "Участок с домом", description: "Данные об участке и строениях" },
  },
  en: {
    title: "Sample cadastral reports",
    description: "Explore real property records for free.",
    action: "View example",
    apartment: { title: "Apartment", description: "54 m² · Chișinău" },
    land: { title: "Land with a house", description: "Land and building details" },
  },
};

function trackExampleClick(sourcePath, exampleType) {
  if (process.env.NODE_ENV === "development") return;
  void fetchWithStatisticsAuth("/api/cadastru/example-clicks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sourcePath, exampleType }),
    keepalive: true,
  }).catch(() => {});
}

export default function CadastruReportExamples({ lang, sourcePath }) {
  const copy = copyByLanguage[lang];

  return (
    <section aria-labelledby="cadastru-report-examples-title"
      className="mx-auto mt-6 max-w-4xl rounded-2xl border border-control-border bg-surface px-4 pt-4 shadow-sm sm:px-5 sm:pt-5 lg:max-w-none">
      <h2 id="cadastru-report-examples-title" className="text-lg font-semibold tracking-tight text-heading">
        {copy.title}
      </h2>
      <p className="mt-2 text-sm leading-6 text-secondary sm:text-base">{copy.description}</p>
      <ul className="mt-1 divide-y divide-divider">
        {reportTypes.map((type) => (
          <li key={type}>
            <Link href={cadastruExamples[type].paths[lang]} prefetch={false}
              onClick={() => trackExampleClick(sourcePath, type)}
              onAuxClick={(event) => {
                if (event.button === 1) trackExampleClick(sourcePath, type);
              }}
              className="group flex min-h-16 items-center gap-3 py-3.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:py-4">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6 shrink-0 text-secondary">
                {type === "apartment"
                  ? <path d="M2 21h20M4 21V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v15m0-12h4a2 2 0 0 1 2 2v10M9 21v-3" />
                  : <path d="m2 11 10-8 10 8M5 10v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-9M9 21v-5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v5" />}
              </svg>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-heading">{copy[type].title}</p>
                <p className="mt-0.5 text-sm text-secondary">{copy[type].description}</p>
              </div>
              <span className="inline-flex max-w-[40%] shrink-0 items-center gap-1.5 text-right text-sm font-semibold text-primary group-hover:underline group-focus-visible:underline sm:text-base">
                {copy.action}
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                  strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0">
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
