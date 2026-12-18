"use client";

import { useCallback, useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./NewsArticleContent.module.css";

const districtImage = "/news/chisinau-preturi-2026-zone.png";
const districtPrices = [
  { name: "Botanica", raw: 8, adjusted: 2.6, individuals: "686", agencies: "3 895" },
  { name: "Buiucani", raw: 7.9, adjusted: 8.8, individuals: "414", agencies: "2 253" },
  { name: "Centru", raw: 0.4, adjusted: 3.4, individuals: "319", agencies: "1 681" },
  { name: "Ciocana", raw: 12, adjusted: 1.5, individuals: "453", agencies: "2 827" },
  { name: "Râșcani", raw: 7.9, adjusted: -4.8, individuals: "398", agencies: "1 780" },
  { name: "Telecentru", raw: 16.3, adjusted: 1.4, individuals: "140", agencies: "1 115" },
  { name: "Poșta Veche", raw: 13.8, adjusted: -1, individuals: "179", agencies: "518" },
  { name: "Sculeni", raw: -1.4, adjusted: null, individuals: "53", agencies: "155" },
  { name: "Aeroport", raw: 24.9, adjusted: null, individuals: "30", agencies: "75" },
];

const chartCopy = {
  ro: {
    title: "Diferențe de preț pe zone",
    unit: "Preț cerut de agenții față de persoane fizice",
    comparison: "Tipul comparației",
    raw: "Diferență brută",
    adjusted: "Apartamente comparabile",
    adjustedLabel: "Diferență pentru apartamente comparabile",
    insufficient: "date insuficiente",
    samples: "Anunțuri analizate în zonă",
    individuals: "Persoane fizice",
    agencies: "Agenții",
    select: "Selectează o zonă pentru numărul de anunțuri.",
    missing: " — Date insuficiente pentru comparația ajustată.",
    download: "Descarcă graficul PNG",
  },
  ru: {
    title: "Разница цен по районам",
    unit: "Цены предложения агентств по сравнению с частными лицами",
    comparison: "Тип сравнения",
    raw: "Разница без корректировки",
    adjusted: "Сопоставимые квартиры",
    adjustedLabel: "Разница для сопоставимых квартир",
    insufficient: "недостаточно данных",
    samples: "Проанализированные объявления в районе",
    individuals: "Частные лица",
    agencies: "Агентства",
    select: "Выберите район, чтобы увидеть количество объявлений.",
    missing: " — Недостаточно данных для скорректированного сравнения.",
    download: "Скачать график PNG",
  },
};

const russianDistrictNames = {
  Botanica: "Ботаника", Buiucani: "Буюканы", Centru: "Центр", Ciocana: "Чеканы",
  "Râșcani": "Рышкановка", Telecentru: "Телецентр", "Poșta Veche": "Почта Веке",
  Sculeni: "Скулянка", Aeroport: "Аэропорт",
};

const axisMin = -5;
const axisMax = 25;
const axisTicks = [axisMin, 0, 10, 20, axisMax];
const percent = new Intl.NumberFormat("ro-RO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function axisPosition(value) {
  return (value - axisMin) / (axisMax - axisMin) * 100;
}

function formatDistrictValue(value) {
  if (value === null) return "—";
  const sign = value < 0 ? "−" : value > 0 ? "+" : "";
  return `${sign}${percent.format(Math.abs(value))}%`;
}

function DistrictPriceChart({ lang }) {
  const copy = chartCopy[lang] || chartCopy.ro;
  const id = useId();
  const [mode, setMode] = useState("adjusted");
  const [expanded, setExpanded] = useState(null);
  const [peeked, setPeeked] = useState(null);

  function hidePeek(index) {
    setPeeked((current) => current === index ? null : current);
  }

  return (
    <figure
      className={styles.chart}
      lang={lang}
      aria-labelledby={`${id}-title`}
      style={{ "--axis-zero": `${axisPosition(0)}%` }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        if (peeked !== null) setPeeked(null);
        else setExpanded(null);
      }}
    >
      <figcaption>
        <span className={styles.title} id={`${id}-title`}>{copy.title}</span>
        <span className={styles.unit}>{copy.unit}</span>
      </figcaption>
      <div className={styles.modes} role="group" aria-label={copy.comparison}>
        {["raw", "adjusted"].map((key) => (
          <button key={key} type="button" aria-pressed={mode === key} onClick={() => setMode(key)}>
            {copy[key]}
          </button>
        ))}
      </div>
      <span className={styles.srOnly} aria-live="polite">
        {mode === "adjusted" ? copy.adjustedLabel : copy.raw}
      </span>

      {districtPrices.map((district, index) => {
        const value = district[mode];
        const name = lang === "ru" ? russianDistrictNames[district.name] : district.name;
        const label = formatDistrictValue(value);
        const detailsId = `${id}-zone-${index}`;
        const isExpanded = expanded === index;
        return (
          <div
            key={district.name}
            className={styles.zone}
            data-peek={peeked === index && !isExpanded ? "" : undefined}
            data-negative={value < 0 ? "" : undefined}
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse" && !isExpanded) setPeeked(index);
            }}
            onPointerLeave={(event) => {
              if (event.pointerType === "mouse") hidePeek(index);
            }}
          >
            <button
              type="button"
              className={styles.zoneButton}
              aria-label={`${name}, ${value === null ? copy.insufficient : label}`}
              aria-expanded={isExpanded}
              aria-controls={detailsId}
              aria-describedby={detailsId}
              onFocus={(event) => {
                if (event.currentTarget.matches(":focus-visible") && !isExpanded) setPeeked(index);
              }}
              onBlur={() => hidePeek(index)}
              onClick={() => {
                setExpanded(isExpanded ? null : index);
                setPeeked(null);
              }}
            >
              <span className={styles.name}>{name}</span>
              <span className={styles.track} aria-hidden="true">
                <span
                  className={styles.bar}
                  style={{
                    left: `${axisPosition(Math.min(value ?? 0, 0))}%`,
                    width: `${Math.abs(value ?? 0) / (axisMax - axisMin) * 100}%`,
                  }}
                />
              </span>
              <span className={styles.value}>{label}</span>
            </button>
            <div className={styles.details} id={detailsId}>
              <strong>{copy.samples}</strong>
              {copy.individuals} {district.individuals} · {copy.agencies} {district.agencies}
            </div>
          </div>
        );
      })}

      <div className={styles.axis} aria-hidden="true">
        <div className={styles.axisTrack}>
          {axisTicks.map((tick) => (
            <span key={tick} style={{ left: `${axisPosition(tick)}%` }}>{String(tick).replace("-", "−")}%</span>
          ))}
        </div>
      </div>
      <span className={styles.note}>
        {copy.select}
        {mode === "adjusted" && copy.missing}
      </span>
      <div className={styles.download}>
        <a href={districtImage} download="catdai-diferente-pret-zone-chisinau.png">{copy.download}</a>
      </div>
    </figure>
  );
}

function isDistrictImage(image) {
  try {
    const url = new URL(image.getAttribute("src"), document.baseURI);
    return url.pathname === districtImage && (
      url.origin === window.location.origin || url.origin === "https://catdai.md"
    );
  } catch {
    return false;
  }
}

export default function NewsArticleContent({ articleHtml, onImageClick, lang = "ro" }) {
  const [chartHost, setChartHost] = useState(null);
  // An unchanged HTML prop keeps React from replacing the portal host on rerender.
  const contentHtml = useMemo(() => ({ __html: articleHtml }), [articleHtml]);
  const attachChart = useCallback((content) => {
    const image = content && articleHtml.includes(districtImage)
      ? Array.from(content.querySelectorAll("img[src]")).find(isDistrictImage)
      : null;

    if (!image) {
      setChartHost(null);
      return;
    }

    // Keep the server-rendered image for readers without JavaScript. Only the
    // registered asset gets a chart, and the rest of the article stays intact.
    const placement = image.closest("p") || image.closest("a, picture") || image;
    const fallback = placement.textContent.trim() === "" && placement.querySelectorAll("img").length === 1
      ? placement
      : image;
    const host = document.createElement("div");
    placement.after(host);
    fallback.classList.add(styles.enhancedFallback);
    setChartHost(host);

    return () => {
      host.remove();
      fallback.classList.remove(styles.enhancedFallback);
    };
  }, [articleHtml]);

  return (
    <>
      <div
        ref={attachChart}
        className="news-content mt-6 text-gray-700 sm:mt-8 sm:text-lg sm:leading-8"
        onClick={onImageClick}
        dangerouslySetInnerHTML={contentHtml}
      />
      {chartHost && createPortal(<DistrictPriceChart lang={lang} />, chartHost)}
    </>
  );
}
