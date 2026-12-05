"use client";

import { useId, useSyncExternalStore } from "react";
import { useTranslation } from "@/context/LanguageContext";
import { getAppearance, setAppearance, subscribeToAppearance } from "@/theme/appearance.mjs";

const getServerAppearance = () => "light";

const options = [
  {
    value: "light",
    label: "footer.appearanceLight",
    icon: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  },
  {
    value: "dark",
    label: "footer.appearanceDark",
    icon: <path d="M20.8 15.3A9 9 0 0 1 8.7 3.2a9 9 0 1 0 12.1 12.1Z" />,
  },
];

export default function FooterAppearance() {
  const { t } = useTranslation();
  const groupName = useId();
  const appearance = useSyncExternalStore(subscribeToAppearance, getAppearance, getServerAppearance);

  return (
    <fieldset className="relative isolate inline-flex shrink-0 items-center rounded-full px-0.5 before:pointer-events-none before:absolute before:inset-x-0 before:inset-y-1 before:-z-10 before:rounded-full before:border before:border-divider before:bg-surface-muted">
      <legend className="sr-only">{t("footer.appearance")}</legend>
      {options.map(({ value, label, icon }) => {
        const name = t(label);

        return (
          <label key={value} data-appearance-option={value} title={name} className="group grid size-11 cursor-pointer place-items-center">
            <input
              type="radio"
              name={groupName}
              value={value}
              checked={appearance === value}
              onChange={() => setAppearance(value)}
              className="peer sr-only"
            />
            <span className="sr-only">{name}</span>
            <span className="footer-appearance-icon grid size-8 place-items-center rounded-full text-muted transition-colors group-hover:bg-surface-hover group-hover:text-heading peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary motion-reduce:transition-none">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="size-[17px]">
                {icon}
              </svg>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
